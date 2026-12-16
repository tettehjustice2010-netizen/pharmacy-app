[app]
title = Pharmacy Manager
package.name = pharmacy
package.domain = org.example
source.dir = .
source.include_exts = py,html,css,js,db
source.exclude_dirs = bin,venv,.venv,.github
version = 1.0.0
requirements = python3,kivy
orientation = portrait
fullscreen = 0
android.api = 33
android.build_tools_version = 35.0.0
android.minapi = 21
android.ndk_api = 21
android.archs = arm64-v8a,armeabi-v7a
android.allow_backup = True
android.accept_sdk_license = True

[buildozer]
log_level = 2
warn_on_root = 1
