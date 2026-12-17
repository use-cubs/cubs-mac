/*
 * Cubs for Mac: the web app (https://usecubs.com/app/) in a window of its own, with a Dock icon, the Mac menus, downloads
 * that land in ~/Downloads, and sign-in links handed over from the browser (src/lib/billing/mac-app.ts).
 *
 * Only Cubs itself loads in the window. Any other web address opens in the person's browser, and the editor links on the
 * Machine page (vscode://, cursor://, claude://) open those apps. A dev server opened from the workspace gets a window of
 * its own here, at its own preview address.
 */
"use strict";

const { app, BrowserWindow, Menu, session, shell, nativeTheme } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const SITE = "https://usecubs.com";
const HOME = `${SITE}/app/`;
const PREVIEW = /^https:\/\/[0-9]{1,5}-[a-f0-9]{12}\.preview\.usecubs\.com(\/|$)/;
/* The apps the Machine page links to, and mail. Nothing else leaves the app by a custom address. */
const OUTSIDE_SCHEMES = new Set(["vscode:", "cursor:", "claude:", "mailto:"]);

let main = null;
/* A sign-in link that arrived before the window was ready. */
let pendingLink = null;

const isCubs = (url) => url === SITE || url.startsWith(`${SITE}/`);
const isPreview = (url) => PREVIEW.test(url);

function openOutside(url) {
  try {
    const { protocol } = new URL(url);
    if (protocol === "https:" || protocol === "http:" || OUTSIDE_SCHEMES.has(protocol)) void shell.openExternal(url);
  } catch {
    /* not an address */
  }
}

/** `cubs://signin?link=<the sign-in link>`: opened in the main window, where the link's binding cookie is. */
function signInFrom(address) {
  let link;
  try {
    const url = new URL(address);
    if (url.protocol !== "cubs:" || url.hostname !== "signin") return;
    link = new URL(url.searchParams.get("link") ?? "");
  } catch {
    return;
  }
  if (link.origin !== SITE || link.pathname !== "/api/auth/callback") return;
  if (!main) {
    pendingLink = link.toString();
    return;
  }
  if (main.isMinimized()) main.restore();
  main.show();
  main.focus();
  void main.loadURL(link.toString());
}

const stateFile = () => path.join(app.getPath("userData"), "window.json");
function savedBounds() {
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    if ([saved.width, saved.height].every((n) => Number.isInteger(n) && n >= 600 && n <= 10000)) return saved;
  } catch {
    /* first run */
  }
  return { width: 1360, height: 860 };
}

function offline(window) {
  void window.loadFile(path.join(__dirname, "offline.html"));
}

/** Rules every window shares: what may load in it, what opens elsewhere. */
function guard(window, allowed) {
  const contents = window.webContents;
  contents.on("will-navigate", (event, url) => {
    if (allowed(url)) return;
    event.preventDefault();
    openOutside(url);
  });
  contents.on("will-redirect", (event, url) => {
    if (allowed(url)) return;
    event.preventDefault();
    openOutside(url);
  });
  contents.setWindowOpenHandler(({ url }) => {
    /* The workspace opens a blank tab first and then sends it to the dev server's preview address, so a blank one may open. */
    if (url === "about:blank" || isPreview(url) || isCubs(url)) {
      return { action: "allow", overrideBrowserWindowOptions: { width: 1200, height: 800, backgroundColor: "#0b0b0c", autoHideMenuBar: true, webPreferences: windowPreferences() } };
    }
    openOutside(url);
    return { action: "deny" };
  });
  contents.on("did-create-window", (child) => guard(child, (url) => isPreview(url) || isCubs(url) || url === "about:blank"));
  contents.on("will-attach-webview", (event) => event.preventDefault());
}

function windowPreferences() {
  return { partition: "persist:cubs", contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, devTools: false };
}

function createWindow() {
  const bounds = savedBounds();
  main = new BrowserWindow({
    ...bounds,
    minWidth: 900,
    minHeight: 600,
    title: "Cubs",
    backgroundColor: "#0b0b0c",
    show: false,
    webPreferences: windowPreferences(),
  });
  guard(main, isCubs);
  main.once("ready-to-show", () => main.show());
  main.webContents.on("did-fail-load", (_event, code, _description, url, isMainFrame) => {
    /* -3 is a navigation that was replaced by another; not a failure. */
    if (isMainFrame && code !== -3 && isCubs(url)) offline(main);
  });
  main.on("close", () => {
    try {
      fs.writeFileSync(stateFile(), JSON.stringify(main.getNormalBounds()));
    } catch {
      /* the next window opens at the default size */
    }
  });
  main.on("closed", () => {
    main = null;
  });
  void main.loadURL(pendingLink ?? HOME);
  pendingLink = null;
}

function menu() {
  const template = [
    { role: "appMenu" },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        { label: "Home", accelerator: "CmdOrCtrl+Shift+H", click: () => main?.loadURL(HOME) },
        { role: "reload" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        { label: "Cubs Docs", click: () => shell.openExternal(`${SITE}/docs/`) },
        { label: "Keyboard Shortcuts", click: () => shell.openExternal(`${SITE}/docs/shortcuts/`) },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  /* The website knows the app by this, to hand sign-in links to it rather than spend them in a browser. Set before any
     window exists, so every request and navigator.userAgent carry it. */
  app.userAgentFallback = `${app.userAgentFallback} CubsMac/${app.getVersion()}`;
  /* macOS delivers cubs:// addresses here, before or after the app is ready. */
  app.on("open-url", (event, url) => {
    event.preventDefault();
    signInFrom(url);
  });
  app.on("second-instance", (_event, argv) => {
    const address = argv.find((arg) => arg.startsWith("cubs://"));
    if (address) signInFrom(address);
    else if (main) main.focus();
  });

  app.whenReady().then(() => {
    nativeTheme.themeSource = "dark";
    app.setAsDefaultProtocolClient("cubs");
    const cubs = session.fromPartition("persist:cubs");
    /* Copy buttons may write to the clipboard; nothing asks for the camera, the microphone or a location. Only Cubs and its
       previews ever load in these windows (guard above). */
    const clipboard = (permission) => permission === "clipboard-sanitized-write";
    cubs.setPermissionRequestHandler((_contents, permission, decide) => decide(clipboard(permission)));
    cubs.setPermissionCheckHandler((_contents, permission) => clipboard(permission));
    /* A backup or a downloaded file goes to Downloads, under a name that is not taken. */
    cubs.on("will-download", (_event, item) => {
      const folder = app.getPath("downloads");
      const { name, ext } = path.parse(item.getFilename() || "download");
      let target = path.join(folder, `${name}${ext}`);
      for (let n = 1; fs.existsSync(target); n += 1) target = path.join(folder, `${name} (${n})${ext}`);
      item.setSavePath(target);
      item.once("done", (_e, state) => {
        if (state === "completed") app.dock?.downloadFinished(target);
      });
    });
    menu();
    createWindow();
    app.on("activate", () => {
      if (!main) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    /* A Mac app stays open with no window; the Dock icon brings one back. */
  });
  app.on("web-contents-created", (_event, contents) => {
    contents.on("will-attach-webview", (event) => event.preventDefault());
  });
}
