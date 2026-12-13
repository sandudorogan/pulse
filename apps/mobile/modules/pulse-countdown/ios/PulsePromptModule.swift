import ExpoModulesCore
import UIKit

public class PulsePromptModule: Module {
  private var task: UIBackgroundTaskIdentifier = .invalid

  public func definition() -> ModuleDefinition {
    Name("PulsePrompt")

    AsyncFunction("begin") {
      guard self.task == .invalid, UIApplication.shared.applicationState != .active else { return }
      self.task = UIApplication.shared.beginBackgroundTask(withName: "Pulse prompt") {
        self.finish()
      }
    }.runOnQueue(.main)

    AsyncFunction("finish") {
      self.finish()
    }.runOnQueue(.main)

    OnAppEntersForeground { self.finish() }
  }

  private func finish() {
    guard task != .invalid else { return }
    UIApplication.shared.endBackgroundTask(task)
    task = .invalid
  }
}
