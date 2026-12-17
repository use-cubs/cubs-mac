"""Turn Electron's own macOS build into Cubs.app: the app's files in Resources/app, its name, bundle id, icon and the
cubs:// address in the Info.plist files, and the helper apps renamed to match (Electron finds them by the main program's
name). Signing and zipping are done by build.sh after this.

Usage: python3 assemble.py <Electron.app> <app folder> <icon-512.png> <icon-1024.png> <version> <out folder>
"""
import os
import plistlib
import shutil
import struct
import sys

NAME = "Cubs"
BUNDLE_ID = "com.usecubs.mac"


def patch_plist(path, changes):
    with open(path, "rb") as handle:
        data = plistlib.load(handle)
    data.update(changes)
    with open(path, "wb") as handle:
        plistlib.dump(data, handle, fmt=plistlib.FMT_XML)


def write_icns(path, png512, png1024):
    """An .icns file holding PNG images: ic09 is 512 px, ic10 is 1024 px (512 at 2x). macOS scales them for the Dock and Finder."""
    chunks = b""
    for kind, source in ((b"ic09", png512), (b"ic10", png1024)):
        with open(source, "rb") as handle:
            data = handle.read()
        if not data.startswith(b"\x89PNG"):
            sys.exit(f"{source} is not a PNG")
        chunks += kind + struct.pack(">I", len(data) + 8) + data
    with open(path, "wb") as handle:
        handle.write(b"icns" + struct.pack(">I", len(chunks) + 8) + chunks)


def main():
    electron_app, app_dir, png512, png1024, version, out = sys.argv[1:7]
    target = os.path.join(out, f"{NAME}.app")
    if os.path.exists(target):
        shutil.rmtree(target)
    shutil.copytree(electron_app, target, symlinks=True)
    contents = os.path.join(target, "Contents")

    os.rename(os.path.join(contents, "MacOS", "Electron"), os.path.join(contents, "MacOS", NAME))
    resources = os.path.join(contents, "Resources")
    default_app = os.path.join(resources, "default_app.asar")
    if os.path.exists(default_app):
        os.remove(default_app)
    shutil.copytree(app_dir, os.path.join(resources, "app"))
    old_icon = os.path.join(resources, "electron.icns")
    if os.path.exists(old_icon):
        os.remove(old_icon)
    write_icns(os.path.join(resources, "cubs.icns"), png512, png1024)

    patch_plist(
        os.path.join(contents, "Info.plist"),
        {
            "CFBundleExecutable": NAME,
            "CFBundleName": NAME,
            "CFBundleDisplayName": NAME,
            "CFBundleIdentifier": BUNDLE_ID,
            "CFBundleIconFile": "cubs.icns",
            "CFBundleShortVersionString": version,
            "CFBundleVersion": version,
            "LSApplicationCategoryType": "public.app-category.developer-tools",
            "NSHumanReadableCopyright": "Cubs",
            "CFBundleURLTypes": [{"CFBundleURLName": "Cubs sign-in", "CFBundleURLSchemes": ["cubs"]}],
        },
    )

    frameworks = os.path.join(contents, "Frameworks")
    for entry in sorted(os.listdir(frameworks)):
        if not (entry.startswith("Electron Helper") and entry.endswith(".app")):
            continue
        new_entry = entry.replace("Electron Helper", f"{NAME} Helper", 1)
        old_exe = entry[: -len(".app")]
        new_exe = new_entry[: -len(".app")]
        helper = os.path.join(frameworks, new_entry)
        os.rename(os.path.join(frameworks, entry), helper)
        os.rename(os.path.join(helper, "Contents", "MacOS", old_exe), os.path.join(helper, "Contents", "MacOS", new_exe))
        suffix = new_exe[len(f"{NAME} Helper"):].strip().strip("()").lower()
        patch_plist(
            os.path.join(helper, "Contents", "Info.plist"),
            {
                "CFBundleExecutable": new_exe,
                "CFBundleName": new_exe,
                "CFBundleDisplayName": new_exe,
                "CFBundleIdentifier": f"{BUNDLE_ID}.helper" + (f".{suffix}" if suffix else ""),
            },
        )
    print(target)


if __name__ == "__main__":
    main()
