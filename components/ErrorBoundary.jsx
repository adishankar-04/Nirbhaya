import React from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || String(error) || "Unexpected error",
    };
  }

  componentDidCatch(error, info) {
    console.error("Nirbhaya ErrorBoundary caught:", error, info);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  render() {
    if (this.state.hasError) {
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: "#FFFFFF",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: "700",
              color: "#DC2626",
              marginBottom: 8,
            }}
          >
            Something went wrong
          </Text>
          <ScrollView style={{ maxHeight: 220, marginBottom: 16 }}>
            <Text style={{ fontSize: 13, color: "#374151" }}>
              {this.state.errorMessage}
            </Text>
          </ScrollView>
          <TouchableOpacity
            onPress={this.handleReset}
            style={{
              backgroundColor: "#7C3AED",
              paddingVertical: 14,
              borderRadius: 12,
              alignItems: "center",
            }}
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 15 }}>
              Try Again
            </Text>
          </TouchableOpacity>
        </View>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
