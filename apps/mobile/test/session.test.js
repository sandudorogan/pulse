import { beforeEach, expect, mock, test } from 'bun:test';

const Platform = { OS: 'ios' };
const AppState = { currentState: 'active' };
const finish = mock();
const update = mock(async () => {});
const activity = { getId: () => 'waiting', update };
let instances = [];
mock.module('../widgets/PulseCountdown', () => ({ default: {
  start: () => { instances = [activity]; return activity; },
  getInstances: () => instances,
} }));
const push = mock();
const countdown = mock();
const notify = mock(async () => 'key');
const dismiss = mock(async () => {});
let state;
mock.module('react-native', () => ({ Platform, AppState }));
mock.module('expo', () => ({ EventEmitter: class {}, requireOptionalNativeModule: () => ({ finish }) }));
mock.module('expo-router', () => ({ router: { push } }));
mock.module('expo-haptics', () => ({ notificationAsync: async () => {}, NotificationFeedbackType: {} }));
mock.module('expo-notifications', () => ({
  scheduleNotificationAsync: notify, dismissNotificationAsync: dismiss,
}));
mock.module('../src/countdown', () => ({ startSystemCountdown: countdown, endSystemCountdown() {} }));
mock.module('../src/state', () => ({
  getState: () => state, setState: patch => { state = { ...state, ...patch }; },
}));

const { prepareCountdown } = await import('../widgets');
const { handlePrompt, closeOpenPrompt } = await import('../src/session');
const prompt = { promptId: 'test-key', label: 'Stage', showAt: Date.now() + 15000, expiresAt: Date.now() + 60000 };

beforeEach(() => {
  mock.clearAllMocks();
  instances = [];
  closeOpenPrompt(prompt.promptId);
  state = { joined: true, filmed: [], autoOpened: [], clockOffsetMs: 100 };
  Platform.OS = 'ios';
  AppState.currentState = 'active';
});

test('iPhone updates the waiting Live Activity without a static alert or camera', async () => {
  prepareCountdown();
  AppState.currentState = 'background';
  handlePrompt(prompt, 'ws');
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(update).toHaveBeenCalledWith(expect.objectContaining({
    promptId: prompt.promptId, showAtDevice: prompt.showAt - 100,
  }), new Date(prompt.expiresAt - 100));
  expect(notify).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
  expect(finish).toHaveBeenCalledTimes(1);
});

test('iPhone alerts once in the background and opens once on return', async () => {
  AppState.currentState = 'background';
  handlePrompt(prompt, 'ws');
  handlePrompt(prompt, 'ws');
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(notify).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledTimes(1);
  expect(push).not.toHaveBeenCalled();
  expect(countdown).not.toHaveBeenCalled();
  AppState.currentState = 'active';
  handlePrompt(prompt, 'active');
  handlePrompt(prompt, 'active');
  expect(dismiss).toHaveBeenCalledWith(prompt.promptId);
  expect(countdown).toHaveBeenCalledTimes(1);
  expect(push).toHaveBeenCalledTimes(1);
});

for (const via of ['ws', 'active']) {
  test('iPhone starts the countdown for a foreground prompt via ' + via, () => {
    handlePrompt(prompt, via);
    expect(countdown.mock.calls[0][0].showAtDevice).toBe(prompt.showAt - 100);
    expect(push).toHaveBeenCalledTimes(1);
    expect(notify).not.toHaveBeenCalled();
  });
}

for (const status of ['active', 'background']) {
  test('Android keeps its socket behavior while ' + status, () => {
    Platform.OS = 'android';
    AppState.currentState = status;
    handlePrompt(prompt, 'ws');
    expect(notify).not.toHaveBeenCalled();
    expect(push).toHaveBeenCalledTimes(1);
    if (status === 'background') expect(countdown).toHaveBeenCalledWith(expect.anything(), true);
    else expect(countdown).not.toHaveBeenCalled();
  });
}
