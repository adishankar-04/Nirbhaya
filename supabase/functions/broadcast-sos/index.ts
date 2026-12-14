// Supabase Edge Function: broadcast-sos
// Sends high-priority Expo Push Notifications to verified Nirbhaya users
// within the SOS alert radius so nearby helpers get notified immediately,
// even when their app is in the background.
//
// Deploy with:
//   supabase functions deploy broadcast-sos

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const EMERGENCY_LABELS: Record<string, string> = {
  general: "Emergency Help Needed",
  followed: "Being Followed",
  unsafe_transport: "Unsafe Transport",
  medical: "Medical Emergency",
  harassment: "Harassment / Threat",
};

const formatDistance = (km: number): string => {
  if (km < 1) {
    return `${Math.max(10, Math.round(km * 1000))}m away`;
  }
  return `${km.toFixed(1)} km away`;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { alertId } = await req.json();
    if (!alertId) {
      return new Response(JSON.stringify({ error: "alertId is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Fetch the active SOS alert with seeker details
    const { data: alert, error: alertError } = await supabaseAdmin
      .from("sos_alerts")
      .select(
        `
        id,
        user_id,
        latitude,
        longitude,
        radius_km,
        emergency_type,
        message,
        status,
        seeker:users!sos_alerts_user_id_fkey (
          name
        )
      `
      )
      .eq("id", alertId)
      .single();

    if (alertError || !alert) {
      return new Response(
        JSON.stringify({ error: "SOS alert not found", details: alertError }),
        {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    if (alert.status !== "active") {
      return new Response(
        JSON.stringify({ notified: 0, reason: "Alert is no longer active" }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    // Query verified nearby users who have push tokens & alerts enabled
    const { data: nearbyUsers, error: nearbyError } = await supabaseAdmin.rpc(
      "get_nearby_users_for_sos",
      {
        p_seeker_id: alert.user_id,
        p_lat: alert.latitude,
        p_lon: alert.longitude,
        p_radius_km: alert.radius_km || 5.0,
      }
    );

    if (nearbyError) {
      throw nearbyError;
    }

    if (!nearbyUsers || nearbyUsers.length === 0) {
      return new Response(
        JSON.stringify({ notified: 0, message: "No nearby users with push tokens found" }),
        {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const seekerName = (alert.seeker as { name?: string } | null)?.name || "A Nirbhaya user";
    const emergencyLabel =
      EMERGENCY_LABELS[alert.emergency_type] || "Emergency Help Needed";

    const messages = nearbyUsers
      .filter((u: { expo_push_token?: string }) =>
        u.expo_push_token?.startsWith("ExponentPushToken[") ||
        u.expo_push_token?.startsWith("ExpoPushToken[")
      )
      .map(
        (u: {
          user_id: string;
          expo_push_token: string;
          distance_km: number;
        }) => ({
          to: u.expo_push_token,
          sound: "default",
          priority: "high",
          channelId: "sos-emergency",
          title: `SOS Alert Nearby (${formatDistance(u.distance_km)})`,
          body: `${seekerName} needs help: ${emergencyLabel}${
            alert.message ? ` — "${alert.message}"` : ""
          }. Tap to view live location.`,
          data: {
            type: "NEARBY_SOS",
            alertId: alert.id,
            latitude: alert.latitude,
            longitude: alert.longitude,
            seekerName,
            emergencyType: alert.emergency_type,
            distanceKm: u.distance_km,
          },
        })
      );

    // Send in batches of 100 (Expo Push API limit per request)
    const batchSize = 100;
    let sentCount = 0;
    for (let i = 0; i < messages.length; i += batchSize) {
      const batch = messages.slice(i, i + batchSize);
      const expoRes = await fetch(EXPO_PUSH_URL, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Accept-encoding": "gzip, deflate",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(batch),
      });

      if (expoRes.ok) {
        sentCount += batch.length;
      }
    }

    return new Response(
      JSON.stringify({
        notified: sentCount,
        totalNearbyFound: nearbyUsers.length,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
