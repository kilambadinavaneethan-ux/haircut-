# Trimly Complete Staging Test Checklist

Verify every item on `trimly-staging` (Beta APK) before promoting to production. Never mark items passed without actually testing them.

## Customer App
- [ ] Registration
- [ ] Mandatory gender selection
- [ ] Login and logout
- [ ] Google authentication (where configured)
- [ ] GPS location detection & settings auto-retry
- [ ] Nearby salons & map view
- [ ] Search and filters
- [ ] All salon categories visible (Men's, Women's, Unisex)
- [ ] Favourites (salons & stylists)
- [ ] Salon profile, logo & cover images
- [ ] Queue joining
- [ ] Appointment booking
- [ ] Holiday date exclusion
- [ ] Staff selection
- [ ] Cancellation
- [ ] Wallet balance & ledger
- [ ] Payment simulation (`TEST PAYMENT` banner shown)
- [ ] Reward credits
- [ ] Reviews and ratings
- [ ] Customer profile & local photo storage
- [ ] Notifications
- [ ] Dynamic loading animations (25-animation rotation, zero immediate repeats)
- [ ] Trimly popup designs

## Owner App
- [ ] Salon registration
- [ ] Multi-salon switching
- [ ] Logo upload & 10 KB compression
- [ ] Cover photo upload & compression
- [ ] Business hours & holiday management
- [ ] Service management
- [ ] Worker ID search (`TR-ST-...`)
- [ ] Professional profile preview
- [ ] Staff invitations & soft removal
- [ ] Attendance & GPS restrictions
- [ ] Dynamic 60s QR generation
- [ ] Queue management & settlement reports

## Staff App
- [ ] Permanent Worker ID
- [ ] Professional profile & performance stats
- [ ] Employment history & repeat customer ratio
- [ ] GPS verification & QR attendance
- [ ] Check-in, check-out & breaks
- [ ] Customer assignment & service completion
- [ ] Joining another salon

## Admin App
- [ ] All 6 admin roles (`super_admin`, `operations_admin`, `finance_admin`, `support_admin`, `account_admin`, `analytics_admin`)
- [ ] Role-based page restrictions
- [ ] Account creation
- [ ] Salon approval & suspension
- [ ] Convenience fee configuration
- [ ] Wallet & reward credit management
- [ ] Maintenance mode
- [ ] GPS master switch & attendance settings
- [ ] System Health dashboard & error monitoring
- [ ] Audit history
- [ ] Testing Center & Release Readiness (STAGING ONLY)

## Database & Isolation
- [ ] Required migrations applied on staging
- [ ] Tables, columns, and RPC functions verified
- [ ] RLS policies verified (zero recursive errors)
- [ ] Foreign key integrity & storage policies verified
- [ ] Staging cannot reach production & vice versa
