# Developer environment

Use Node 24 and the committed lockfile with `npm ci`, then `npm run build:shared`. Keep the installed Expo 58, React Native 0.88 and React 19.3 family together. Start one of `npm run customer`, `npm run staff`, `npm run owner:web`, `npm run owner:mobile`, `npm run admin:web` and `npm run admin:mobile` at a time.

Use only public Supabase URL and anon credentials from a disposable project in frontend environment files. See .env.example for client prefixes. On a physical phone use the development machine's reachable address. Keep service and payment secrets entirely separate from client builds. Do not paste environment output into logs.

The free map uses MapLibre and OpenFreeMap. Keep attribution visible, verify provider usage terms before launch, and plan a tested fallback for slow tiles. Discovery travel time is a straight-line approximation. Nearby filters use a bounding box followed by a distance check. General discovery is limited to 250 results.

For customer push set EXPO_PUBLIC_EAS_PROJECT_ID, Android FCM credentials in the Expo project and optional EXPO_ACCESS_TOKEN in the Edge runtime. Schedule an authenticated POST to /functions/v1/dispatch with x-quickcut-job every minute. Use a disposable physical-device build and verify permissions, token rotation, [Expo push receipts](https://docs.expo.dev/push-notifications/sending-notifications/), logout and duplicate prevention. Remote delivery is disabled while the silent-hours option is enabled. Local alerts keep their own schedule. The server sends generic updates. Other role registrations, full event coverage and terminated-app routing remain open.
