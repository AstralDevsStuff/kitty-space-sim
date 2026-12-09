import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "space.kitty.simulator",
  appName: "Kitty Space",
  webDir: "dist",
  android: {
    allowMixedContent: false,
    backgroundColor: "#07080c",
  },
  server: {
    androidScheme: "https",
  },
};

export default config;
