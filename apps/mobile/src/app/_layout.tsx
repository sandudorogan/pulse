import { useEffect } from 'react';
import { setToolsButtonVisible } from 'expo-dev-client';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { startSession } from '../session';
import { startUploads } from '../uploads';
import { useStore } from '../state';
import { theme } from '../theme';

if (__DEV__) setToolsButtonVisible(false);

const KEEP_AWAKE_TAG = 'pulse-enrolled';

export default function RootLayout() {
  const keepAwake = useStore((s) => s.joined && s.settings.keepAwake);

  useEffect(() => {
    const stop = startSession();
    startUploads();
    return stop;
  }, []);

  // An enrolled phone that locks itself drops the WebSocket (tech spec 8).
  useEffect(() => {
    if (keepAwake) void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
    else void Promise.resolve(deactivateKeepAwake(KEEP_AWAKE_TAG)).catch(() => {});
  }, [keepAwake]);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.color.bg },
          animation: 'fade',
        }}
      >
        <Stack.Screen
          name="clip/[id]"
          options={{
            presentation: 'transparentModal',
            contentStyle: { backgroundColor: 'transparent' },
            animation: 'slide_from_bottom',
            gestureEnabled: false,
          }}
        />
        <Stack.Screen name="clips" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="prompt/[id]" options={{ gestureEnabled: false, animation: 'fade' }} />
      </Stack>
    </>
  );
}
