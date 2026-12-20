import { Stack } from "expo-router";
import { AuthProvider } from "../api/AuthContext";
import { useEffect } from "react";
import { LogBox, Platform } from "react-native";
import { useFonts } from "expo-font";
import { Ionicons } from "@expo/vector-icons";
import ProtectedRoute from "../components/auth/ProtectedRoute";
import "../global.css";

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
  });

  useEffect(() => {
    LogBox.ignoreLogs([
      "AsyncStorage has been extracted from react-native core",
      "props.pointerEvents is deprecated",
      '"shadow*" style props are deprecated',
      "6000ms timeout exceeded",
    ]);

    if (Platform.OS === "web" && typeof window !== "undefined") {
      const handleRejection = (event: PromiseRejectionEvent) => {
        if (event.reason?.message?.includes("6000ms timeout exceeded")) {
          event.preventDefault();
        }
      };
      window.addEventListener("unhandledrejection", handleRejection);
      return () => window.removeEventListener("unhandledrejection", handleRejection);
    }
  }, []);

  return (
    <AuthProvider>
      <ProtectedRoute>
        <Stack screenOptions={{ headerShown: false, animation: "slide_from_right" }}>
          {/* Public screens */}
          <Stack.Screen name="index" />
          <Stack.Screen name="disclaimer" />
          <Stack.Screen name="landing" />
          <Stack.Screen name="typeOfUser" />
          <Stack.Screen name="login" />
          <Stack.Screen name="SignIn" />
          <Stack.Screen name="SignUp" />
          <Stack.Screen name="Terms" />

          {/* Auth screens */}
          <Stack.Screen name="(auth)/SignIn" />
          <Stack.Screen name="(auth)/login" />
          <Stack.Screen name="(auth)/SignUp" />
          <Stack.Screen name="(auth)/ResetPassword" />
          <Stack.Screen name="(auth)/Terms" />

          {/* Patient screens */}
          <Stack.Screen name="(patient)" />

          {/* Practitioner (tabs) screens */}
          <Stack.Screen name="(tabs)" />

          {/* Standalone screens */}
          <Stack.Screen name="AddPatient" options={{ headerShown: false }} />
          <Stack.Screen name="PatientDetail/[id]" options={{ headerShown: false }} />
        </Stack>
      </ProtectedRoute>
    </AuthProvider>
  );
}
