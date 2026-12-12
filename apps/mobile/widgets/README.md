# PulseCountdown

`PulseCountdown.tsx` draws the iPhone Lock Screen and Dynamic Island countdown.
Import these calls from `widgets/index.ts` in the attendee app.

```ts
startPulseCountdown(prompt, clockOffsetMs); // On a WebSocket prompt, before navigation
endPulseCountdowns();                       // On Saved or Expired
startTestCountdown(clockOffsetMs);          // On the Settings test button (15 seconds)
```

Keep the in-app countdown and haptics running even when start returns `false`.
