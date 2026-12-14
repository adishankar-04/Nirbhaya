-- ============================================================================
-- Nirbhaya: Complete Safety Suite Schema Migration
-- Enables:
--   1. Trusted Emergency Contacts
--   2. Auto-Evidence Audio Recordings (metadata + storage bucket)
--   3. Safe Zones & Crowdsourced Street Safety Heatmap Pins
--   4. Safety Check-In ("Walk With Me") Sessions
-- ============================================================================

-- 1. Trusted Emergency Contacts (up to 5 per user)
CREATE TABLE IF NOT EXISTS public.emergency_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  relationship TEXT DEFAULT 'Trusted Contact',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_emergency_contacts_user
  ON public.emergency_contacts (user_id, created_at DESC);

-- 2. Auto-Evidence Audio Recordings linked to SOS alerts
CREATE TABLE IF NOT EXISTS public.sos_evidence_clips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  alert_id UUID REFERENCES public.sos_alerts(id) ON DELETE SET NULL,
  storage_path TEXT NOT NULL,
  public_url TEXT,
  duration_seconds INTEGER DEFAULT 0,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sos_evidence_user
  ON public.sos_evidence_clips (user_id, created_at DESC);

-- 3. Safe Zones & Crowdsourced Street Safety Heatmap Pins
CREATE TABLE IF NOT EXISTS public.safety_pins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  safety_type TEXT NOT NULL CHECK (safety_type IN ('safe', 'caution')),
  category TEXT NOT NULL CHECK (
    category IN (
      'safe_zone',
      'police_booth',
      'pharmacy_24x7',
      'well_lit',
      'unsafe_area',
      'poor_lighting',
      'harassment_spot'
    )
  ),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  upvotes INTEGER NOT NULL DEFAULT 1,
  upvoted_by UUID[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_safety_pins_type_created
  ON public.safety_pins (safety_type, created_at DESC);

-- 4. Walk-With-Me Check-In Timer Sessions
CREATE TABLE IF NOT EXISTS public.safety_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
  destination TEXT,
  duration_minutes INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'checked_in', 'escalated_sos', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_safety_checkins_user_status
  ON public.safety_checkins (user_id, status);

-- 5. RPC: Upvote / confirm a crowdsourced safety pin (idempotent toggle)
CREATE OR REPLACE FUNCTION public.toggle_safety_pin_upvote(p_pin_id UUID)
RETURNS TABLE (id UUID, upvotes INTEGER, has_upvoted BOOLEAN)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_already BOOLEAN;
  v_new_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT v_uid = ANY(upvoted_by) INTO v_already
  FROM public.safety_pins
  WHERE public.safety_pins.id = p_pin_id;

  IF v_already THEN
    UPDATE public.safety_pins
    SET
      upvoted_by = array_remove(upvoted_by, v_uid),
      upvotes = GREATEST(0, upvotes - 1)
    WHERE public.safety_pins.id = p_pin_id
    RETURNING public.safety_pins.upvotes INTO v_new_count;

    RETURN QUERY SELECT p_pin_id, v_new_count, false;
  ELSE
    UPDATE public.safety_pins
    SET
      upvoted_by = array_append(upvoted_by, v_uid),
      upvotes = upvotes + 1
    WHERE public.safety_pins.id = p_pin_id
    RETURNING public.safety_pins.upvotes INTO v_new_count;

    RETURN QUERY SELECT p_pin_id, v_new_count, true;
  END IF;
END;
$$;

-- 6. Row Level Security Policies
ALTER TABLE public.emergency_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sos_evidence_clips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_checkins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage their own emergency contacts" ON public.emergency_contacts;
CREATE POLICY "Users manage their own emergency contacts"
  ON public.emergency_contacts
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users manage their own evidence clips" ON public.sos_evidence_clips;
CREATE POLICY "Users manage their own evidence clips"
  ON public.sos_evidence_clips
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Authenticated users can view all safety pins" ON public.safety_pins;
CREATE POLICY "Authenticated users can view all safety pins"
  ON public.safety_pins
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Authenticated users can create safety pins" ON public.safety_pins;
CREATE POLICY "Authenticated users can create safety pins"
  ON public.safety_pins
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete their own safety pins" ON public.safety_pins;
CREATE POLICY "Users can delete their own safety pins"
  ON public.safety_pins
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users manage their own safety checkins" ON public.safety_checkins;
CREATE POLICY "Users manage their own safety checkins"
  ON public.safety_checkins
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 7. Storage bucket for SOS audio evidence (private by default)
INSERT INTO storage.buckets (id, name, public)
VALUES ('sos-evidence', 'sos-evidence', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Users upload their own SOS evidence" ON storage.objects;
CREATE POLICY "Users upload their own SOS evidence"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'sos-evidence'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Users read their own SOS evidence" ON storage.objects;
CREATE POLICY "Users read their own SOS evidence"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'sos-evidence'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- 8. Enable Realtime on safety_pins so new safe/unsafe zone pins appear live
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'safety_pins'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.safety_pins;
  END IF;
END $$;
