import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import Uppy from "@uppy/core";
import Tus from "@uppy/tus";
import GoldenRetriever from "@uppy/golden-retriever";
import UppyDashboard from "@uppy/react/dashboard";
import "@uppy/core/css/style.min.css";
import "@uppy/dashboard/css/style.min.css";

import { Cloud, Folder, File, Upload, Plus, Search, LogOut, Download, Trash2, RefreshCw, HardDrive, FileArchive, Image, FileText, ArrowLeft, Edit3, Menu, PanelLeftClose } from "lucide-react";

import { getFiles, createFolder, deleteFile, deleteFolder, renameItem, getStats, getDownloadUrl, API_BASE } from "../api/filesApi";
import { logout } from "../api/authApi";
import FilePreview from "../components/FilePreview";

const TOTAL_STORAGE_BYTES = 10 * 1024 ** 3;

function size(n) {
  if (n == null) return "—";
  if (n === 0) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), u.length - 1);
  return `${(n / 1024 ** i).toFixed(i ? 2 : 0)} ${u[i]}`
}
function icon(item) {
  if (item.type === "folder") return <Folder size={34} />
    ;
  const e = item.name.split(".").pop()?.toLowerCase();
  if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(e)) return <Image size={34} />
    ;
  if (["zip", "rar", "7z", "tar", "gz"].includes(e)) return <FileArchive size={34} />
    ;
  if (["pdf", "txt", "doc", "docx"].includes(e)) return <FileText size={34} />
    ;
  return <File size={34} />

}
export default function Dashboard({ onLogout }) {
  const [path, setPath] = useState("");
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState({ files: 0, folders: 0, totalSize: 0 });
  const [q, setQ] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const [showUpload, setShowUpload] = useState(false);
  const [preview, setPreview] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStatus, setUploadStatus] = useState("ready");
  const [uppy, setUppy] = useState(null);
  const fileRef = useRef(null);
  const folderRef = useRef(null);
  const pathRef = useRef(path);
  const reloadRef = useRef(null);
  const user = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem("mycloud_user") || "{}");
    } catch {
      return {};
    }
  }, []);
  const uploadStoreId = String(user.id || user.username || "default");

  const load = useCallback(async () => {
    try {
      const [f, s] = await Promise.all([getFiles(path), getStats()]);
      setItems(f.files || []);
      setStats(s);
    } catch (e) { setErr(e.message) } finally { setLoading(false) }
  }, [path]);

  const reload = useCallback(() => {
    setErr("");
    setLoading(true);
    return load();
  }, [load]);

  useEffect(() => {
    pathRef.current = path;
    reloadRef.current = reload;
  }, [path, reload]);

  useEffect(() => {
    const timer = window.setTimeout(() => load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const filtered = useMemo(() =>
    items.filter(x =>
      x.name.toLowerCase().includes(q.toLowerCase())), [items, q]);

  function navigateTo(nextPath) {
    setErr("");
    setLoading(true);
    setPath(nextPath);
  }
  function openFolder(n) { navigateTo(path ? `${path}/${n}` : n) } function back() {
    const a = path.split("/").filter(Boolean);
    a.pop();
    navigateTo(a.join("/"))
  }
  function openItem(item) {
    if (item.type === "folder") openFolder(item.name);
    else setPreview(item);
  }
  function handleCardKeyDown(event, item) {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openItem(item);
    }
  }
  async function normalUpload(e) {
    const files = [...(e.target.files || [])];
    if (files.length) {
      setShowUpload(true);
      addFiles(files);
    }
    e.target.value = "";
  }
  function toggleSidebar() {
    if (window.matchMedia("(max-width: 700px)").matches) {
      setMobileSidebarOpen(open => !open);
    } else {
      setSidebarCollapsed(collapsed => !collapsed);
    }
  }
  function handleLogout() {
    logout();
    onLogout();
  }
  function startTus() {
    if (uploadStatus !== "uploading") {
      setUploadProgress(0);
      setUploadStatus("ready");
    }
    setShowUpload(true);
  }
  async function newFolder() {
    const n = prompt("Folder name");
    if (!n) return;
    try {
      await createFolder(n, path);
      await reload()
    } catch (e) { setErr(e.message) }
  }
  async function remove(item) {
    if (!confirm(`Delete “${item.name}”?`)) return;
    try {
      if (item.type === "folder") await deleteFolder(path ? `${path}/${item.name}` : item.name);
      else await deleteFile(item.name, path);
      await reload()
    } catch (e) { setErr(e.message) }
  }
  async function rename(item) {
    const n = prompt("New name", item.name);
    if (!n || n === item.name) return;
    try {
      await renameItem(path ? `${path}/${item.name}` : item.name, n);
      await reload()
    } catch (e) { setErr(e.message) }
  }
  async function download(item) {
    try {
      const url = await getDownloadUrl(item.name, path);
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      setErr(error.message || "Unable to download file");
    }
  }
  const parts = path.split("/").filter(Boolean);

  useEffect(() => {
    let fileSequence = 0;
    let disposed = false;
    const u = new Uppy({
      id: `mycloud-uploads-${uploadStoreId}`,
      autoProceed: false,
      onBeforeFileAdded: file => ({
        ...file,
        id: `${file.id}-${++fileSequence}`,
      }),
    });
    const token = localStorage.getItem("mycloud_token");
    u.use(Tus, {
      endpoint: `${API_BASE}/tus`,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      withCredentials: true,
      chunkSize: 8 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000, 10000],
    });
    u.on("restored", () => {
      if (disposed) return;

      const restoredFiles = u.getFiles();
      const pendingFiles = restoredFiles.filter(
        file => !file.progress.uploadComplete,
      );
      if (!pendingFiles.length) return;

      setShowUpload(true);
      if (pendingFiles.some(file => file.isGhost)) {
        setUploadStatus("failed");
        setErr(
          "A pending upload could not be restored from this browser. Re-select the file to upload it again.",
        );
        return;
      }

      setUploadStatus("uploading");
      setUploadProgress(u.getState().totalProgress || 0);
      window.setTimeout(() => {
        if (!disposed) u.emit("restore-confirmed");
      }, 0);
    });
    u.use(GoldenRetriever, {
      expires: 7 * 24 * 60 * 60 * 1000,
      indexedDB: {
        maxFileSize: 10 * 1024 ** 3,
        maxTotalSize: 10 * 1024 ** 3,
      },
    });
    u.on("file-added", file => {
      if (!file.meta.filename || file.meta.destinationPath === undefined) {
        u.setFileMeta(file.id, {
          ...(!file.meta.filename && { filename: file.name }),
          ...(file.meta.destinationPath === undefined && {
            destinationPath: pathRef.current,
          }),
        });
      }
    });
    u.on("upload-progress", () => {
      setUploadStatus("uploading");
      setUploadProgress(u.getState().totalProgress || 0);
    });
    u.on("complete", result => {
      if (result.failed.length) {
        setUploadStatus("failed");
      } else {
        setUploadStatus("complete");
        setUploadProgress(100);
      }
      reloadRef.current()
    });
    u.on("upload-error", (_, e) => {
      setUploadStatus("failed");
      setErr(e.message || String(e));
    });

    function pauseUploads() {
      u.pauseAll();
      if (
        u.getFiles().some(
          file => file.progress.uploadStarted && !file.progress.uploadComplete,
        )
      ) {
        setUploadStatus("paused");
      }
    }

    function resumeUploads() {
      u.resumeAll();
      if (
        u.getFiles().some(
          file => file.progress.uploadStarted && !file.progress.uploadComplete,
        )
      ) {
        setUploadStatus("uploading");
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") pauseUploads();
      else resumeUploads();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", pauseUploads);
    window.addEventListener("pageshow", resumeUploads);

    setUppy(u);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", pauseUploads);
      window.removeEventListener("pageshow", resumeUploads);
      u.destroy();
    };
  }, [uploadStoreId]);

  function addFiles(files) {
    if (!files.length) return;
    if (!uppy) {
      setErr("Upload is still initializing. Please try again.");
      return;
    }
    setUploadProgress(0);
    setUploadStatus("uploading");
    for (const file of files) {
      uppy.addFile({
        name: file.name,
        type: file.type,
        data: file,
        meta: {
          filename: file.name,
          destinationPath: path,
          relativePath: file.webkitRelativePath
            ? file.webkitRelativePath.split("/").slice(0, -1).join("/")
            : "",
        },
      });
    }
    uppy.upload();
  }
  const storagePercent = Math.min(
    (stats.totalSize / TOTAL_STORAGE_BYTES) * 100,
    100,
  );
  const username = user.username || "User";
  const sidebarVisible = window.matchMedia("(max-width: 700px)").matches
    ? mobileSidebarOpen
    : !sidebarCollapsed;

  return <div className={`dashboard ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
    {mobileSidebarOpen && (
      <button
        type="button"
        className="sidebar-overlay"
        aria-label="Close navigation"
        onClick={() => setMobileSidebarOpen(false)}
      />
    )}
    <aside className={`sidebar ${mobileSidebarOpen ? "sidebar-mobile-open" : ""}`}>
      <div className="sidebar-brand">
        <div className="sidebar-logo">
          <Cloud size={25} />
        </div>
        <span>
          MyCloud</span>
      </div>
      <nav className="sidebar-nav">
        <button className="nav-item active" onClick={() =>
          navigateTo("")}>
          <HardDrive size={19} />
          My Files</button>
        <button className="nav-item" onClick={startTus}>
          <Upload size={19} />
          Upload</button>
        <button className="nav-item" onClick={() =>
          fileRef.current?.click()}>
          <File size={19} />
          Quick Upload</button>
        <button className="nav-item" onClick={() =>
          folderRef.current?.click()}>
          <Folder size={19} />
          Upload Folder</button>
      </nav>
      <div className="sidebar-bottom">
        <div className="mini-storage">
          <div className="mini-storage-title">
            <HardDrive size={16} />
            Storage</div>
          <div className="storage-bar">
            <div className="storage-progress" style={{ width: `${storagePercent}%` }} />
          </div>
          <p>
            {size(stats.totalSize)} / {size(TOTAL_STORAGE_BYTES)}</p>
          <small>{stats.files} files • {stats.folders} folders</small>
        </div>
        <button className="nav-item logout-button" onClick={handleLogout}>
          <LogOut size={19} />
          Logout</button>
      </div>
    </aside>
    <main className="main-content">
      <header className="top-header">
        <button
          type="button"
          className="sidebar-toggle"
          onClick={toggleSidebar}
          aria-label={sidebarVisible ? "Hide sidebar" : "Show sidebar"}
          title={sidebarVisible ? "Hide sidebar" : "Show sidebar"}
        >
          {sidebarVisible ? <PanelLeftClose size={20} /> : <Menu size={20} />}
        </button>
        <div className="mobile-brand">
          <Cloud size={23} />
          MyCloud</div>
        <div className="search-box">
          <Search size={19} />
          <input placeholder="Search files…" value={q} onChange={e =>
            setQ(e.target.value)} />
        </div>
        <div className="header-user profile-container">
          <button
            type="button"
            className="avatar avatar-trigger"
            aria-label="Open account menu"
            aria-expanded={userMenuOpen}
            onClick={() => setUserMenuOpen(open => !open)}
          >
            {username.slice(0, 1).toUpperCase()}
          </button>
          <div className="user-info">
            <strong>{username}</strong>
            <span>
              Personal Cloud</span>
          </div>
          {userMenuOpen && (
            <div className="profile-dropdown">
              <div className="profile-dropdown-info">
                <div>
                  <strong>{username}</strong>
                  <span>Personal Cloud</span>
                </div>
              </div>
              <button type="button" className="profile-signout" onClick={handleLogout}>
                <LogOut size={17} />
                Logout
              </button>
            </div>
          )}
        </div>
      </header>
      <section className="content">
        <div className="page-heading">
          <div>
            <h1>
              My Files</h1>
            <p>
              {path || "Root storage"}</p>
          </div>
          <div className="action-buttons">
            <button className="secondary-button" onClick={newFolder}>
              <Plus size={18} />
              New Folder</button>
            <button className="primary-button" onClick={startTus}>
              <Upload size={18} />
              Upload</button>
            <input ref={fileRef} hidden type="file" multiple onChange={normalUpload} />
            <input
              ref={folderRef}
              hidden
              type="file"
              multiple
              webkitdirectory=""
              directory=""
              onChange={normalUpload}
            />
          </div>
        </div>
        <div className="stats-grid">
          <div className="stat-card">
            <File size={21} />
            <div>
              <span>
                Files</span>
              <strong>
                {stats.files}</strong>
            </div>
          </div>
          <div className="stat-card">
            <Folder size={21} />
            <div>
              <span>
                Folders</span>
              <strong>
                {stats.folders}</strong>
            </div>
          </div>
          <div className="stat-card">
            <HardDrive size={21} />
            <div>
              <span>Storage used / total</span>
              <strong>
                {size(stats.totalSize)} / {size(TOTAL_STORAGE_BYTES)}</strong>
            </div>
          </div>
        </div>
        <div className="breadcrumb">
          <button onClick={() =>
            navigateTo("")}>
            My Files</button>
          {parts.map((p, i) =>
            <div className="breadcrumb-item" key={`${p}-${i}`}>
              <span>
                /</span>
              <button onClick={() =>
                navigateTo(parts.slice(0, i + 1).join("/"))}>
                {p}</button>
            </div>
          )}</div>
        {err && <div className="error-banner">
          {err}<button onClick={() =>
            setErr("")}>
            ×</button>
        </div>
        }<div className="files-section">
          <div className="files-section-header">
            <h2>
              {path ? parts.at(-1) : "All Files"}</h2>
            <div>
              <button className="refresh-button" onClick={reload}>
                <RefreshCw size={17} />
                Refresh</button>
            </div>
          </div>
          <div className="folder-navigation">
            <button className="back-folder-button" onClick={back} disabled={!path}>
              <ArrowLeft size={18} />
              Back</button>
            <span>
              {path || "My Files"}</span>
          </div>
          {loading ? <div className="empty-state">
            <RefreshCw className="spin" size={35} />
            <h3>
              Loading files…</h3>
          </div>
            : !filtered.length ? <div className="empty-state">
              <Folder size={35} />
              <h3>
                {q ? "No matching files" : "This folder is empty"}</h3>
              <p>
                Upload a file or create a folder to get started.</p>
            </div>
              : <div className="file-grid">
                {filtered.map(item =>
                  <div
                    className="file-card file-card-clickable"
                    key={item.name}
                    role="button"
                    tabIndex={0}
                    onClick={() => openItem(item)}
                    onKeyDown={event => handleCardKeyDown(event, item)}
                    aria-label={`${item.type === "folder" ? "Open folder" : "Preview file"} ${item.name}`}
                  >
                    <div className="file-icon">
                      {icon(item)}</div>
                    <div className="file-details">
                      <h3 title={item.name}>
                        {item.name}</h3>
                      <span>
                        {item.type === "folder" ? "Folder" : size(item.size)}</span>
                    </div>
                    <div className="file-actions">
                      {item.type === "folder" ? (
                        <button title="Open" onClick={event => {
                          event.stopPropagation();
                          openFolder(item.name);
                        }}>
                          <Folder size={16} />
                        </button>
                      ) : (
                        <>
                          <button title="Download" onClick={event => {
                            event.stopPropagation();
                            download(item);
                          }}>
                            <Download size={16} />
                          </button>
                        </>
                      )}
                      <button title="Rename" onClick={event => {
                        event.stopPropagation();
                        rename(item);
                      }}>
                        <Edit3 size={16} />
                      </button>
                      <button title="Delete" className="delete-action" onClick={event => {
                        event.stopPropagation();
                        remove(item);
                      }}>
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                )}</div>
          }</div>
      </section>
    </main>
    {showUpload && uppy && <div className="modal-backdrop">
      <div className="upload-modal">
        <div className="modal-head">
          <h2>
            Resumable upload</h2>
          <button onClick={() =>
            setShowUpload(false)}>
            ×</button>
        </div>
        <UppyDashboard uppy={uppy} proudlyDisplayPoweredByUppy={false} height={380} width="100%" />
        <div className="upload-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={uploadProgress}>
          <div className="upload-progress-fill" style={{ width: `${uploadProgress}%` }} />
        </div>
        <p className="upload-progress-label">
          {uploadStatus === "complete"
            ? "Upload complete"
            : uploadStatus === "failed"
              ? "Upload failed"
              : uploadStatus === "paused"
                ? "Paused while this page is in the background. It will resume when you return."
              : uploadStatus === "uploading"
                ? `Uploading… ${Math.round(uploadProgress)}%`
                : "Ready to upload"}
        </p>
        <p className="upload-note">
          Uploads pause in the background and resume when you return. Pending uploads are saved in this browser for up to 7 days, subject to available browser storage. Destination: <b>
            {path || "/"}</b>
        </p>
        <div className="modal-actions">
          <label className="primary-button">
            Choose files<input hidden type="file" multiple onChange={e => {
              addFiles([...e.target.files]);
              e.target.value = "";
            }} />
          </label>
          <button
            type="button"
            className="secondary-button"
            onClick={() => folderRef.current?.click()}
          >
            Choose folder
          </button>
          <button className="secondary-button" onClick={() =>
            setShowUpload(false)}>
            Close</button>
        </div>
      </div>
    </div>
    }{preview && <FilePreview file={preview} folderPath={path} onClose={() => setPreview(null)} />}
  </div>

}
