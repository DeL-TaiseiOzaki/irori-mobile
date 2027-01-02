# irori-mobile contributor contract

This repository owns the Expo / React Native app for Android and iOS, its tests
and its Google Play listing. Read the [README](README.md) for setup and commands.
In the shared development workspace, follow the workspace AGENTS.md as well.

- Keep the desktop checkout beside this one as `../irori`. Import its remote
  control protocol through `src/core/shared.ts`. Keep shared logic out of UI
  components so the integration tests can run it against the desktop service.
- Use TypeScript and the existing Japanese and English copy conventions.
  Keep changes on a dedicated branch and open a pull request against `main`.
  Coordinate changes to the desktop protocol in the desktop repository.
- For code changes run `npm run typecheck`, `npm test` and
  `npm run test:integration`. Check Android bundling for Metro or native changes,
  and the iOS build with `npm run ios:build` for native ones.
  Use disposable test data. Real device tests and signing require owner approval.
- Keep pairing links, user data, credentials, upload keys and generated native
  projects out of Git. The [Google Play guide](store/PLAY.md) describes the
  owner-managed signing and submission steps. Dispatch a workflow that changes
  Google Play only when the owner asks for that release or listing update.
