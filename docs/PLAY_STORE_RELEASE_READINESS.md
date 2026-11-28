# BabyCam™ Google Play release readiness

## Current release status
This repository is a Vite/React web application with Capacitor dependencies. A successful Vercel deployment is a web deployment, not an Android APK or Android App Bundle (AAB).

The checked-in `android/` directory currently contains only `android/app/src`; the Gradle wrapper and Android Gradle build files were not present when this checklist was prepared. Therefore no installable APK or Play Store AAB can be truthfully claimed as built from this repository yet.

## Required before Android release
- [ ] Restore/generate a complete Capacitor Android platform (Gradle wrapper, root Gradle settings/build files, app Gradle config, manifest, resources).
- [ ] Confirm application ID `io.babycam.app`, display name `BabyCam™`, version name and monotonically increasing version code.
- [ ] Set production AdMob App ID and ad unit IDs; remove Google sample/test IDs from release configuration.
- [ ] Verify camera, microphone, notifications, foreground-service/background behavior, privacy disclosures and Android 13+ permission flows.
- [ ] Configure production Supabase URL/public key and verify all Edge Function secrets, especially LiveKit.
- [ ] Run a signed debug APK smoke test, then generate a signed release AAB with a protected upload key.
- [ ] Test on physical Android devices: owner camera, viewer, invitation, revoke, reconnect, background/foreground, battery saver, Wi-Fi/mobile handoff and low bandwidth.
- [ ] Complete Play Console app access instructions, privacy policy URL, Data safety form, ads declaration, target audience/content rating, app category, contact details and app access credentials for reviewers.
- [ ] Supply Play Store icon (512x512), feature graphic (1024x500), phone screenshots, short description and full description. Review existing artwork for exact Play asset dimensions and legibility.
- [ ] Complete internal testing, fix all crashes and policy issues, then closed testing and production rollout according to the Play Console account's current requirements.

## Security and operational release gates
- [ ] Configure secrets in Supabase Edge Function Secrets; never put service-role or provider secrets in Vite/browser variables.
- [ ] Verify Stripe/BitPay sandbox lifecycle and webhook retries before enabling paid plans. Keep unverified payment providers disabled.
- [ ] Attach `babycam.io` to the intended Vercel production project and verify DNS/HTTPS/canonical URLs.
- [ ] Confirm backup/restore, admin access controls, incident contact, support email and monitoring.
- [ ] Do not advertise the app as a safety-certified or medical-grade infant monitor. Clearly disclose that it is a supplementary monitoring tool and not a substitute for responsible adult supervision.

## Build outputs
- APK: not yet built.
- AAB: not yet built.
- Play Console release: not yet submitted.
