#!/usr/bin/env ruby
require 'xcodeproj'

cn = ARGV == ['--remove-cn']
path = File.join(__dir__, cn ? 'ios-cn' : 'ios', 'App/App.xcodeproj')
project = Xcodeproj::Project.open(path)
app = project.targets.fetch(0)
raise 'Expected App target' unless app.name == 'App'
name = 'FlowDayWidget'
embed = 'Embed Foundation Extensions'
widget = project.targets.find { |t| t.name == name }

if cn
  app.dependencies.select { |d| d.target == widget }.each(&:remove_from_project)
  app.copy_files_build_phases.find { |p| p.name == embed }.remove_from_project
  widget.frameworks_build_phase.files_references.each(&:remove_from_project)
  widget.product_reference.remove_from_project
  widget.remove_from_project
  project.main_group[name].remove_from_project
  project.save
  # Reload to discard objects no longer reachable from the project.
  Xcodeproj::Project.open(path).save
  exit
end
exit if widget

widget = project.new_target(:app_extension, name, :ios, '17.0')
widget.build_configurations.each do |config|
  settings = app.build_configurations.find { |c| c.name == config.name }.build_settings
  %w[MARKETING_VERSION CURRENT_PROJECT_VERSION SWIFT_VERSION DEVELOPMENT_TEAM TARGETED_DEVICE_FAMILY].each do |key|
    config.build_settings[key] = settings.fetch(key)
  end
  if config.name == "Release"
    %w[DEPLOYMENT_POSTPROCESSING STRIP_INSTALLED_PRODUCT STRIP_STYLE].each do |key|
      config.build_settings[key] = settings.fetch(key)
    end
  end
  config.build_settings.merge!(
    'PRODUCT_NAME' => name,
    'PRODUCT_BUNDLE_IDENTIFIER' => 'zone.mindflow.flowday.widget',
    'INFOPLIST_FILE' => "#{name}/Info.plist",
    'CODE_SIGN_ENTITLEMENTS' => "#{name}/#{name}.entitlements",
    'CODE_SIGN_STYLE' => 'Automatic',
    'APPLICATION_EXTENSION_API_ONLY' => 'YES',
    'SKIP_INSTALL' => 'YES'
  )
end
group = project.main_group.new_group(name, name)
group.new_file('Info.plist')
group.new_file("#{name}.entitlements")
%w[FlowDayWidget.swift WidgetData.swift].each do |source|
  widget.source_build_phase.add_file_reference(group.new_file(source))
end
%w[Art pillars.json Nunito.ttf].each do |resource|
  ref = group.new_file(resource)
  ref.last_known_file_type = 'folder' if resource == 'Art'
  widget.resources_build_phase.add_file_reference(ref)
end
widget.add_system_frameworks(%w[WidgetKit SwiftUI])
widget.frameworks_build_phase.files_references.each do |ref|
  ref.source_tree = 'SDKROOT'
  ref.path = "System/Library/Frameworks/#{ref.name}"
end
app.add_dependency(widget)
phase = app.new_copy_files_build_phase(embed)
phase.symbol_dst_subfolder_spec = :plug_ins
phase.add_file_reference(widget.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }
project.save
