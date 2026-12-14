jest.mock(
  "@react-native-async-storage/async-storage",
  () =>
    require("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
}));

jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: "SafeAreaView",
  SafeAreaProvider: ({ children }) => children,
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
}));

jest.mock("react-native-webview", () => ({
  WebView: "WebView",
}));

jest.mock("expo-location", () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: "granted",
  })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 28.6139, longitude: 77.209 },
  })),
  Accuracy: { High: 4 },
}));

jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(async () => {}),
  impactAsync: jest.fn(async () => {}),
  NotificationFeedbackType: { Error: "error", Warning: "warning", Success: "success" },
  ImpactFeedbackStyle: { Heavy: "heavy" },
}));

jest.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: jest.fn(async () => ({
        data: { session: { user: { id: "u1", email: "test@example.com" } } },
        error: null,
      })),
    },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      in: jest.fn().mockReturnThis(),
      neq: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      maybeSingle: jest.fn(async () => ({ data: null, error: null })),
      single: jest.fn(async () => ({ data: null, error: null })),
    })),
    rpc: jest.fn(async () => ({ data: [], error: null })),
    channel: jest.fn(() => ({
      on: jest.fn().mockReturnThis(),
      subscribe: jest.fn(() => ({ unsubscribe: jest.fn() })),
    })),
    storage: { from: jest.fn() },
    functions: { invoke: jest.fn(async () => ({ data: null })) },
  },
  emailSignIn: jest.fn(),
  emailSignUp: jest.fn(),
  getUserFromDb: jest.fn(async () => ({
    user_id: "u1",
    name: "Lakshmi",
    email: "lakshmi@example.com",
    verified: true,
    verification_status: "verified",
    age: 22,
    bio: "Hello",
    phone_number: "9999999999",
    sharing_location: false,
  })),
  getActiveTrips: jest.fn(async () => []),
  updateUserLocation: jest.fn(async () => ({})),
  updateLocationSharingStatus: jest.fn(async () => ({})),
  startSharingMyLocation: jest.fn(async () => jest.fn()),
  startLocationSharing: jest.fn(() => ({ unsubscribe: jest.fn() })),
}));

import React from "react";
import renderer, { act } from "react-test-renderer";
import { UserContext } from "../context/userContextProvider";
import { SOSProvider } from "../context/sosContextProvider";
import { SafetyProvider } from "../context/safetyContextProvider";
import LoginScreen from "../app/(auth)/login";
import Home from "../app/(tabs)/home";
import SOSAlertsScreen from "../app/(tabs)/sos-alerts";
import SafetyHubScreen from "../app/(tabs)/safety-hub";
import SafetyMapScreen from "../app/(tabs)/safety-map";

const mockUser = {
  id: "u1",
  name: "Lakshmi",
  email: "lakshmi@example.com",
  phone: "9999999999",
  age: 22,
  bio: "Member",
  location: { latitude: 28.6139, longitude: 77.209 },
  friends: [],
  isVerified: true,
  verificationStatus: "verified",
};

const renderWithProviders = async (element) => {
  let tree;
  await act(async () => {
    tree = renderer.create(
      <UserContext.Provider
        value={{ user: mockUser, isLoading: false, fetchUser: jest.fn() }}
      >
        <SOSProvider>
          <SafetyProvider>{element}</SafetyProvider>
        </SOSProvider>
      </UserContext.Provider>
    );
  });
  return tree;
};

describe("Screen Render Smoke Tests", () => {
  test("LoginScreen renders cleanly", async () => {
    const tree = await renderWithProviders(<LoginScreen />);
    expect(tree.toJSON()).toBeTruthy();
    await act(async () => tree.unmount());
  });

  test("Home renders cleanly with SOS & Safety Toolkit", async () => {
    const tree = await renderWithProviders(<Home />);
    expect(tree.toJSON()).toBeTruthy();
    await act(async () => tree.unmount());
  });

  test("SOSAlertsScreen renders cleanly", async () => {
    const tree = await renderWithProviders(<SOSAlertsScreen />);
    expect(tree.toJSON()).toBeTruthy();
    await act(async () => tree.unmount());
  });

  test("SafetyHubScreen renders cleanly", async () => {
    const tree = await renderWithProviders(<SafetyHubScreen />);
    expect(tree.toJSON()).toBeTruthy();
    await act(async () => tree.unmount());
  });

  test("SafetyMapScreen renders cleanly", async () => {
    const tree = await renderWithProviders(<SafetyMapScreen />);
    expect(tree.toJSON()).toBeTruthy();
    await act(async () => tree.unmount());
  });
});
