# PulseCountdown

`PulseCountdown.tsx` draws the iPhone lock screen and Dynamic Island countdown (tech spec 8).
`index.ts` exports `liveActivity`, shaped like `LiveActivityImpl` in `src/countdown.ts`.

Register it once at startup (A, in `index.ts` or `src/countdown.ts`):

```ts
import { liveActivity } from './widgets';
registerLiveActivity(liveActivity);
```

`start` throws when Live Activities are off in the iPhone settings. `startSystemCountdown` already catches that, so the in-app countdown carries on.

Look: follow [docs/design-spec.md](../../../docs/design-spec.md), section 8. The colours in `PulseCountdown.tsx` do not match it yet.
