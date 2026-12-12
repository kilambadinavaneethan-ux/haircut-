# QuickCut local upgrade

Baseline e73c025 on feat/quickcut-production-upgrade. The initial working tree was clean. Preserve Expo 58, React Native 0.88, shared UI and Supabase. Run heavy checks sequentially.

1. Protect accounts, snapshot prices and durations, correct reporting and queue errors, isolate database CI.
2. Replace commission with integer paise customer fees, trusted payments and append-only weekly settlements. Extend database contracts in forward migrations.
3. Integrate customer, staff, owner and admin screens, queue transitions and notification delivery.
4. Improve maps, accessibility, Tamil support and polling. Review access controls and exercise synthetic fixtures.
5. Check Android exports and web builds, document configuration, rollback and evidence. Live services and publication remain out of scope.
