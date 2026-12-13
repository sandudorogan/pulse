Pod::Spec.new do |s|
  s.name = 'PulsePrompt'
  s.version = '1.0.0'
  s.summary = 'Finish prompt delivery when Pulse leaves the screen'
  s.author = 'Pulse'
  s.homepage = 'https://pulse.dorogans.com'
  s.license = 'Proprietary'
  s.source = { git: 'https://github.com/sandudorogan/pulse.git' }
  s.platform = :ios, '16.4'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
end
