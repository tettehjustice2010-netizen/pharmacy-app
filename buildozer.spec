[app]
title = Pharmacy Manager
package.name = pharmacy
package.domain = org.example
source.dir = .
source.include_exts = py,png,kv,db
source.exclude_dirs = bin,venv,.venv,.github
version = 1.1.0
icon.filename = %(source.dir)s/icon.png
presplash.filename = %(source.dir)s/presplash.png
android.presplash_color = #0E6B5C
requirements = python3,kivy==2.3.1,sqlite3,filetype
p4a.branch = v2024.01.21
orientation = portrait
fullscreen = 0
android.api = 33
android.build_tools_version = 33.0.1
android.minapi = 21
android.ndk_api = 21
android.archs = arm64-v8a,armeabi-v7a,x86_64
android.allow_backup = True
android.accept_sdk_license = True

[buildozer]
log_level = 2
warn_on_root = 1
