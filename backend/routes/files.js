const express = require("express");
const multer = require("multer");
const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const mime = require("mime-types");
const jwt = require("jsonwebtoken");

const db = require("../database");
const {
  STORAGE_ROOT,
  TUS_TEMP_ROOT,
  MAX_UPLOAD_BYTES,
  JWT_SECRET,
} = require("../config");
const { authenticateToken } = require("../middleware/authmidware");

const { Server: TusServer } = require("@tus/server");
const { FileStore } = require("@tus/file-store");

const router = express.Router();

// ============================================
// STORAGE INITIALIZATION
// ============================================

fs.mkdirSync(STORAGE_ROOT, { recursive: true });

const STORAGE_REAL_ROOT = fs.realpathSync(STORAGE_ROOT);

// ============================================
// PATH SECURITY HELPERS
// ============================================

// Check whether a path is inside storage root.
function isInsideRoot(target) {
  const relative = path.relative(STORAGE_REAL_ROOT, target);

  return (
    relative === "" ||
    (!relative.startsWith(".." + path.sep) &&
      relative !== ".." &&
      !path.isAbsolute(relative))
  );
}

// Normalize relative paths.
function normalizeRelative(input) {
  if (typeof input !== "string") return null;

  let relative = input.trim();

  if (!relative || relative === "/") {
    return relative === "/" ? "" : "";
  }

  if (relative.includes("\0")) return null;

  relative = relative.replace(/\\/g, "/");

  // Reject absolute paths and drive paths.
  if (
    path.posix.isAbsolute(relative) ||
    /^[a-zA-Z]:/.test(relative) ||
    relative.startsWith("//")
  ) {
    return null;
  }

  const segments = relative.split("/");

  // Reject directory traversal.
  if (
    segments.some(
      (segment) => segment === ".." || segment === "." || segment === "",
    )
  ) {
    return null;
  }

  return segments.join("/");
}

// Resolve a path safely inside STORAGE_ROOT.
// Symbolic links are rejected to prevent filesystem escapes.
function safePath(input) {
  const relative = normalizeRelative(input);

  if (relative === null) return null;

  const resolved = path.resolve(
    STORAGE_REAL_ROOT,
    ...relative.split("/").filter(Boolean),
  );

  if (!isInsideRoot(resolved)) return null;

  // Check every existing component for symbolic links.
  let current = resolved;

  while (isInsideRoot(current)) {
    try {
      const stat = fs.lstatSync(current);

      if (stat.isSymbolicLink()) return null;

      const real = fs.realpathSync(current);

      if (!isInsideRoot(real)) return null;
    } catch (error) {
      if (error.code !== "ENOENT") return null;
    }

    if (current === STORAGE_REAL_ROOT) break;

    const parent = path.dirname(current);

    if (parent === current) return null;

    current = parent;
  }

  return isInsideRoot(current) ? resolved : null;
}

// ============================================
// FILENAME VALIDATION
// ============================================

function validateName(input) {
  if (typeof input !== "string") {
    return { ok: false, error: "Invalid name" };
  }

  const name = input.trim();

  if (
    !name ||
    name === "." ||
    name === ".." ||
    name.length > 255 ||
    /[<>:"/\\|?*\x00-\x1F]/.test(name) ||
    /[. ]$/.test(name)
  ) {
    return { ok: false, error: "Invalid file or folder name" };
  }

  // Windows reserved device names.
  const baseName = name.split(".")[0];

  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(baseName)) {
    return { ok: false, error: "Reserved filename" };
  }

  return { ok: true, name };
}

// Resolve a file or folder inside a parent directory.
function itemPath(folder, name) {
  const relative = normalizeRelative(folder || "");
  const valid = validateName(name);

  if (relative === null || !valid.ok) return null;

  return safePath(relative ? `${relative}/${valid.name}` : valid.name);
}

// ============================================
// DATABASE HELPERS
// ============================================

function dbUpsert(name, type, relPath, size = 0) {
  const now = new Date().toISOString();

  db.prepare("DELETE FROM files WHERE name = ? AND path = ?").run(
    name,
    relPath,
  );

  db.prepare(
    `
    INSERT INTO files(name,type,path,size,created_at,modified_at)
    VALUES(?,?,?,?,?,?)
  `,
  ).run(name, type, relPath, size, now, now);
}

function dbRemove(name, relPath) {
  db.prepare("DELETE FROM files WHERE name = ? AND path = ?").run(
    name,
    relPath,
  );
}

// Remove a file/folder and all its descendants from database.
function removeDbTree(relPath) {
  const normalized = normalizeRelative(relPath);

  if (!normalized) return;

  const name = path.posix.basename(normalized);
  const parent = path.posix.dirname(normalized);

  const parentPath = parent === "." ? "" : parent;
  const prefix = `${normalized}/`;

  db.prepare(
    `
    DELETE FROM files
    WHERE (name = ? AND path = ?)
       OR path = ?
       OR substr(path, 1, ?) = ?
  `,
  ).run(name, parentPath, normalized, prefix.length, prefix);
}

// Sync one filesystem item into database.
function syncItem(relPath) {
  const abs = safePath(relPath);

  if (!abs || !fs.existsSync(abs)) return;

  const stat = fs.lstatSync(abs);

  if (stat.isSymbolicLink()) return;

  const normalized = normalizeRelative(relPath);

  if (!normalized) return;

  const name = path.posix.basename(normalized);
  const parent = path.posix.dirname(normalized);
  const parentPath = parent === "." ? "" : parent;

  dbUpsert(
    name,
    stat.isDirectory() ? "folder" : "file",
    parentPath,
    stat.isDirectory() ? 0 : stat.size,
  );
}

// Sync folder and all its contents.
async function syncTree(relPath) {
  const abs = safePath(relPath);

  if (!abs || !fs.existsSync(abs)) return;

  const stat = fs.lstatSync(abs);

  if (stat.isSymbolicLink()) return;

  syncItem(relPath);

  if (!stat.isDirectory()) return;

  const entries = await fsp.readdir(abs, {
    withFileTypes: true,
  });

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;

    await syncTree(`${relPath}/${entry.name}`);
  }
}

// ============================================
// AUTHENTICATION
// ============================================

router.use((req, res, next) => {
  const previewToken = req.query.token;
  const expectedScope = req.path.startsWith("/preview/")
    ? "file-preview"
    : req.path.startsWith("/download/")
      ? "file-download"
      : null;

  if (expectedScope && typeof previewToken === "string") {
    try {
      const claims = jwt.verify(previewToken, JWT_SECRET);

      if (claims.scope !== expectedScope || typeof claims.filePath !== "string") {
        return res.status(401).json({ error: "Invalid file access token" });
      }

      req.previewClaims = claims;
      return next();
    } catch {
      return res.status(401).json({ error: "Invalid or expired preview token" });
    }
  }

  return authenticateToken(req, res, next);
});

// ============================================
// MULTER UPLOAD CONFIGURATION
// ============================================

const upload = multer({
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
  },

  storage: multer.diskStorage({
    destination(req, file, cb) {
      const relative = normalizeRelative(req.query.path || "");
      const dest = relative === null ? null : safePath(relative);

      if (!dest || !fs.existsSync(dest) || !fs.lstatSync(dest).isDirectory()) {
        return cb(new Error("Invalid upload folder"));
      }

      cb(null, dest);
    },

    filename(req, file, cb) {
      const valid = validateName(file.originalname);

      if (!valid.ok) {
        return cb(new Error(valid.error));
      }

      const relative = normalizeRelative(req.query.path || "");
      const dest = relative === null ? null : safePath(relative);

      if (!dest) {
        return cb(new Error("Invalid upload folder"));
      }

      const target = path.join(dest, valid.name);

      if (fs.existsSync(target)) {
        return cb(new Error("File already exists"));
      }

      cb(null, valid.name);
    },
  }),
});

function createFileAccessUrl(req, res, scope) {
  const relative = normalizeRelative(req.query.path || "");
  const valid = validateName(req.params.name);
  const abs =
    relative === null || !valid.ok ? null : itemPath(relative, valid.name);

  if (!abs || !fs.existsSync(abs) || !fs.lstatSync(abs).isFile()) {
    return res.status(404).json({ error: "File not found" });
  }

  const filePath = relative ? `${relative}/${valid.name}` : valid.name;
  const token = jwt.sign({ scope, filePath }, JWT_SECRET, {
    expiresIn: "1h",
  });
  const endpoint = scope === "file-preview" ? "preview" : "download";
  const query = new URLSearchParams({ path: relative || "", token });

  res.set("Cache-Control", "no-store");
  return res.json({
    url: `${req.baseUrl}/${endpoint}/${encodeURIComponent(valid.name)}?${query}`,
  });
}

// ============================================
// LIST FILES
// ============================================

router.get("/files", (req, res) => {
  try {
    console.log("req", req.query.path);
    const relative = normalizeRelative(req.query.path || "");
    const abs = relative === null ? null : safePath(relative);
    console.log(
      "relative",
      relative,
      !abs,
      !fs.existsSync(abs),
      !fs.lstatSync(abs).isDirectory(),
      !abs || !fs.existsSync(abs) || !fs.lstatSync(abs).isDirectory(),
    );

    if (!abs || !fs.existsSync(abs) || !fs.lstatSync(abs).isDirectory()) {
      return res.status(400).json({
        error: "Invalid folder path",
      });
    }
    console.log("abs", abs);
    const entries = fs.readdirSync(abs, {
      withFileTypes: true,
    });
    console.log("entries", entries);
    const files = entries
      .filter((entry) => !entry.isSymbolicLink())
      .map((entry) => {
        const fullPath = safePath(
          relative ? `${relative}/${entry.name}` : entry.name,
        );

        if (!fullPath) return null;

        const stat = fs.lstatSync(fullPath);

        return {
          name: entry.name,
          type: stat.isDirectory() ? "folder" : "file",
          size: stat.isDirectory() ? null : stat.size,
          createdAt: stat.birthtime,
          modifiedAt: stat.mtime,
        };
      })
      .filter(Boolean);

    res.json({
      path: relative || "/",
      count: files.length,
      files,
    });
  } catch (error) {
    console.error("List files error:", error);

    res.status(500).json({
      error: "Unable to read folder",
    });
  }
});

// ============================================
// DOWNLOAD FILE
// ============================================

router.get("/download/:name", (req, res) => {
  try {
    const relative = normalizeRelative(req.query.path || "");
    const abs = relative === null ? null : itemPath(relative, req.params.name);
    const valid = validateName(req.params.name);
    const filePath = relative
      ? `${relative}/${valid.ok ? valid.name : ""}`
      : valid.ok
        ? valid.name
        : "";

    if (
      req.previewClaims &&
      req.previewClaims.filePath !== filePath
    ) {
      return res.status(403).json({ error: "Download token does not match file" });
    }

    if (!abs || !fs.existsSync(abs) || !fs.lstatSync(abs).isFile()) {
      return res.status(404).json({
        error: "File not found",
      });
    }

    res.download(abs, path.basename(abs));
  } catch (error) {
    console.error("Download error:", error);

    res.status(500).json({
      error: "Unable to download file",
    });
  }
});

router.get("/download-url/:name", (req, res) =>
  createFileAccessUrl(req, res, "file-download"),
);

// ============================================
// PREVIEW FILE
// PDF, images, audio, video and text.
// Supports HTTP Range requests.
// ============================================

router.get("/preview-url/:name", (req, res) =>
  createFileAccessUrl(req, res, "file-preview"),
);

router.get("/preview/:name", (req, res) => {
  try {
    const relative = normalizeRelative(req.query.path || "");
    const abs = relative === null ? null : itemPath(relative, req.params.name);

    const valid = validateName(req.params.name);
    const filePath = relative
      ? `${relative}/${valid.ok ? valid.name : ""}`
      : valid.ok
        ? valid.name
        : "";

    if (
      req.previewClaims &&
      req.previewClaims.filePath !== filePath
    ) {
      return res.status(403).json({ error: "Preview token does not match file" });
    }

    if (!abs || !fs.existsSync(abs) || !fs.lstatSync(abs).isFile()) {
      return res.status(404).json({
        error: "File not found",
      });
    }

    const stat = fs.statSync(abs);
    const fileSize = stat.size;

    const mimeType = mime.lookup(req.params.name) || "application/octet-stream";

    res.set({
      "Content-Type": mimeType,
      "Content-Disposition": "inline",
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    });

    const range = req.headers.range;

    if (!range) {
      res.set("Content-Length", fileSize);

      if (req.method === "HEAD") {
        return res.status(200).end();
      }

      return fs.createReadStream(abs).pipe(res);
    }

    const match = /^bytes=(\d*)-(\d*)$/.exec(range);

    if (!match || fileSize === 0) {
      res.set("Content-Range", `bytes */${fileSize}`);
      return res.status(416).end();
    }

    let start;
    let end;

    if (match[1] === "") {
      const suffix = Number(match[2]);

      if (!Number.isSafeInteger(suffix) || suffix <= 0) {
        res.set("Content-Range", `bytes */${fileSize}`);
        return res.status(416).end();
      }

      start = Math.max(0, fileSize - suffix);
      end = fileSize - 1;
    } else {
      start = Number(match[1]);
      end = match[2] === "" ? fileSize - 1 : Number(match[2]);
    }

    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      start >= fileSize ||
      end < start
    ) {
      res.set("Content-Range", `bytes */${fileSize}`);
      return res.status(416).end();
    }

    end = Math.min(end, fileSize - 1);

    const length = end - start + 1;

    res.status(206).set({
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Content-Length": length,
    });

    if (req.method === "HEAD") return res.end();

    return fs
      .createReadStream(abs, {
        start,
        end,
      })
      .pipe(res);
  } catch (error) {
    console.error("Preview error:", error);

    if (!res.headersSent) {
      res.status(500).json({
        error: "Unable to preview file",
      });
    } else {
      res.destroy(error);
    }
  }
});

// ============================================
// UPLOAD FILE
// ============================================

router.post("/upload", (req, res) => {
  upload.single("file")(req, res, (error) => {
    if (error) {
      return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
        error: error.message || "Upload failed",
      });
    }

    try {
      if (!req.file) {
        return res.status(400).json({
          error: "File is required",
        });
      }

      const relative = normalizeRelative(req.query.path || "");

      if (relative === null) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({
          error: "Invalid upload path",
        });
      }

      dbUpsert(req.file.filename, "file", relative, req.file.size);

      res.status(201).json({
        message: "Upload successful",
        file: {
          name: req.file.filename,
          size: req.file.size,
          path: relative,
        },
      });
    } catch (err) {
      console.error("Upload error:", err);

      res.status(500).json({
        error: "Unable to save uploaded file",
      });
    }
  });
});

// ============================================
// CREATE FOLDER
// ============================================

router.post("/folders", (req, res) => {
  try {
    const parent = normalizeRelative(req.body?.path || "");
    const valid = validateName(req.body?.name);

    const parentAbs = parent === null ? null : safePath(parent);

    if (
      !valid.ok ||
      !parentAbs ||
      !fs.existsSync(parentAbs) ||
      !fs.lstatSync(parentAbs).isDirectory()
    ) {
      return res.status(400).json({
        error: valid.ok ? "Invalid parent folder" : valid.error,
      });
    }

    const target = safePath(parent ? `${parent}/${valid.name}` : valid.name);

    if (!target) {
      return res.status(400).json({
        error: "Invalid folder path",
      });
    }

    if (fs.existsSync(target)) {
      return res.status(409).json({
        error: "Folder already exists",
      });
    }

    fs.mkdirSync(target);

    dbUpsert(valid.name, "folder", parent, 0);

    res.status(201).json({
      message: "Folder created",
    });
  } catch (error) {
    console.error("Create folder error:", error);

    res.status(500).json({
      error: "Unable to create folder",
    });
  }
});

// ============================================
// RENAME ITEM
// ============================================

router.patch("/items/rename", (req, res) => {
  try {
    const relative = normalizeRelative(req.body?.path || "");
    const valid = validateName(req.body?.newName);

    const src = relative === null ? null : safePath(relative);

    if (!src || !relative || !valid.ok || !fs.existsSync(src)) {
      return res.status(400).json({
        error: "Invalid source or name",
      });
    }

    const parent = path.dirname(src);
    const dest = safePath(
      path.posix.join(
        path.relative(STORAGE_REAL_ROOT, parent).replace(/\\/g, "/"),
        valid.name,
      ),
    );

    if (!dest || fs.existsSync(dest)) {
      return res.status(409).json({
        error: "Destination already exists",
      });
    }

    const oldName = path.basename(src);
    const oldParent = path.posix.dirname(relative);
    const parentRel = oldParent === "." ? "" : oldParent;

    fs.renameSync(src, dest);

    const row = db
      .prepare("SELECT type,size FROM files WHERE name=? AND path=?")
      .get(oldName, parentRel);

    // Update root entry and descendant paths in database.
    removeDbTree(relative);

    const newRelative = parentRel ? `${parentRel}/${valid.name}` : valid.name;

    syncTree(newRelative).catch(console.error);

    res.json({
      message: "Renamed",
    });
  } catch (error) {
    console.error("Rename error:", error);

    res.status(500).json({
      error: "Unable to rename item",
    });
  }
});

// ============================================
// COPY ITEM
// ============================================

router.post("/items/copy", async (req, res) => {
  try {
    const source = normalizeRelative(req.body?.source || "");
    const destination = normalizeRelative(req.body?.destination || "");

    if (!source || !destination || source === destination) {
      return res.status(400).json({
        error: "Invalid source or destination",
      });
    }

    const src = safePath(source);
    const dst = safePath(destination);

    if (!src || !dst || !fs.existsSync(src) || fs.existsSync(dst)) {
      return res.status(400).json({
        error: "Invalid source or destination",
      });
    }

    const stat = fs.lstatSync(src);

    if (stat.isSymbolicLink()) {
      return res.status(400).json({
        error: "Symbolic links are not supported",
      });
    }

    if (stat.isDirectory() && destination.startsWith(`${source}/`)) {
      return res.status(400).json({
        error: "Cannot copy a folder into itself",
      });
    }

    const destinationParent = path.dirname(dst);

    if (!fs.existsSync(destinationParent)) {
      return res.status(400).json({
        error: "Destination folder does not exist",
      });
    }

    await fsp.cp(src, dst, {
      recursive: true,
      force: false,
      errorOnExist: true,
      dereference: false,
      filter: (sourcePath) => {
        try {
          return !fs.lstatSync(sourcePath).isSymbolicLink();
        } catch {
          return false;
        }
      },
    });

    await syncTree(destination);

    res.json({
      message: "Copied",
    });
  } catch (error) {
    console.error("Copy error:", error);

    res.status(400).json({
      error: error.message || "Copy failed",
    });
  }
});

// ============================================
// MOVE ITEM
// ============================================

router.post("/items/move", async (req, res) => {
  try {
    const source = normalizeRelative(req.body?.source || "");
    const destination = normalizeRelative(req.body?.destination || "");

    if (!source || !destination || source === destination) {
      return res.status(400).json({
        error: "Invalid source or destination",
      });
    }

    const src = safePath(source);
    const dst = safePath(destination);

    if (!src || !dst || !fs.existsSync(src) || fs.existsSync(dst)) {
      return res.status(400).json({
        error: "Invalid source or destination",
      });
    }

    const stat = fs.lstatSync(src);

    if (stat.isSymbolicLink()) {
      return res.status(400).json({
        error: "Symbolic links are not supported",
      });
    }

    if (stat.isDirectory() && destination.startsWith(`${source}/`)) {
      return res.status(400).json({
        error: "Cannot move a folder into itself",
      });
    }

    if (!fs.existsSync(path.dirname(dst))) {
      return res.status(400).json({
        error: "Destination folder does not exist",
      });
    }

    await fsp.rename(src, dst);

    removeDbTree(source);
    await syncTree(destination);

    res.json({
      message: "Moved",
    });
  } catch (error) {
    console.error("Move error:", error);

    res.status(400).json({
      error: error.message || "Move failed",
    });
  }
});

// ============================================
// DELETE FILE
// ============================================

router.delete("/files/:name", (req, res) => {
  try {
    const relative = normalizeRelative(req.query.path || "");
    const abs = relative === null ? null : itemPath(relative, req.params.name);

    if (!abs || !fs.existsSync(abs) || !fs.lstatSync(abs).isFile()) {
      return res.status(404).json({
        error: "File not found",
      });
    }

    fs.unlinkSync(abs);

    dbRemove(req.params.name, relative);

    res.json({
      message: "File deleted",
    });
  } catch (error) {
    console.error("Delete file error:", error);

    res.status(500).json({
      error: "Unable to delete file",
    });
  }
});

// ============================================
// DELETE FOLDER
// ============================================

router.delete("/folders", (req, res) => {
  try {
    const relative = normalizeRelative(req.query.path || "");
    const abs = relative === null ? null : safePath(relative);

    if (
      !abs ||
      !relative ||
      !fs.existsSync(abs) ||
      !fs.lstatSync(abs).isDirectory()
    ) {
      return res.status(400).json({
        error: "Invalid folder",
      });
    }

    fs.rmSync(abs, {
      recursive: true,
      force: false,
    });

    removeDbTree(relative);

    res.json({
      message: "Folder deleted",
    });
  } catch (error) {
    console.error("Delete folder error:", error);

    res.status(500).json({
      error: "Unable to delete folder",
    });
  }
});

// ============================================
// SEARCH FILES
// ============================================

router.get("/search", (req, res) => {
  try {
    const query = String(req.query.q || "").trim();

    if (!query) {
      return res.status(400).json({
        error: "Search query is required",
      });
    }

    const term = `%${query}%`;

    const results = db
      .prepare(
        `
      SELECT id,name,type,path,size,created_at,modified_at
      FROM files
      WHERE name LIKE ? OR path LIKE ?
      ORDER BY name
    `,
      )
      .all(term, term);

    res.json({
      query,
      count: results.length,
      results,
    });
  } catch (error) {
    console.error("Search error:", error);

    res.status(500).json({
      error: "Search failed",
    });
  }
});

// ============================================
// STORAGE STATISTICS
// ============================================

router.get("/stats", (req, res) => {
  try {
    const files = db
      .prepare(
        `
      SELECT COUNT(*) count,
      COALESCE(SUM(size),0) total_size
      FROM files
      WHERE type='file'
    `,
      )
      .get();

    const folders = db
      .prepare(
        `
      SELECT COUNT(*) count
      FROM files
      WHERE type='folder'
    `,
      )
      .get();

    res.json({
      files: files.count,
      folders: folders.count,
      totalSize: files.total_size,
    });
  } catch (error) {
    console.error("Stats error:", error);

    res.status(500).json({
      error: "Unable to retrieve storage statistics",
    });
  }
});

// ============================================
// TUS RESUMABLE UPLOAD ENDPOINT
// ============================================

fs.mkdirSync(TUS_TEMP_ROOT, { recursive: true });

const tusServer = new TusServer({
  path: "/api/tus",

  datastore: new FileStore({
    directory: TUS_TEMP_ROOT,
  }),

  maxSize: MAX_UPLOAD_BYTES,
  allowedCredentials: true,

  // Validate destination folder when upload starts.
  async onUploadCreate(req, upload) {
    const requestUrl = new URL(req.url, "http://localhost");

    const basePath = normalizeRelative(
      upload.metadata?.destinationPath ??
        requestUrl.searchParams.get("path") ??
        "",
    );
    const relativePath = normalizeRelative(upload.metadata?.relativePath || "");
    const relative =
      basePath === null || relativePath === null
        ? null
        : normalizeRelative(
            [basePath, relativePath].filter(Boolean).join("/"),
          );
    const pathSegments = relativePath ? relativePath.split("/") : [];

    if (
      relative === null ||
      pathSegments.some((segment) => !validateName(segment).ok)
    ) {
      throw {
        status_code: 400,
        body: "Invalid upload folder",
      };
    }

    const destination = safePath(basePath);

    if (
      !destination ||
      !fs.existsSync(destination) ||
      !fs.lstatSync(destination).isDirectory()
    ) {
      throw {
        status_code: 400,
        body: "Upload folder does not exist",
      };
    }

    const finalDestination = safePath(relative);
    if (!finalDestination) {
      throw {
        status_code: 400,
        body: "Invalid upload folder",
      };
    }

    fs.mkdirSync(finalDestination, { recursive: true });
    if (relativePath) {
      const segments = relative.split("/");
      for (let index = 0; index < segments.length; index += 1) {
        syncItem(segments.slice(0, index + 1).join("/"));
      }
      await syncTree(relative);
    }

    return {
      metadata: {
        ...upload.metadata,
        destinationPath: relative,
        relativePath: "",
      },
    };
  },

  // Move completed upload into actual cloud storage.
  async onUploadFinish(req, upload) {
    try {
      const filename = upload.metadata?.filename;
      const destinationPath = upload.metadata?.destinationPath || "";

      const valid = validateName(filename);

      if (!valid.ok) {
        throw new Error("Invalid uploaded filename");
      }

      const relative = normalizeRelative(destinationPath);

      if (relative === null) {
        throw new Error("Invalid destination folder");
      }

      const tempFile = path.join(TUS_TEMP_ROOT, upload.id);

      const destinationFolder = safePath(relative);

      if (
        !destinationFolder ||
        !fs.existsSync(destinationFolder) ||
        !fs.lstatSync(destinationFolder).isDirectory()
      ) {
        throw new Error("Destination folder not found");
      }

      const finalFile = itemPath(relative, valid.name);

      if (!finalFile) {
        throw new Error("Invalid destination file path");
      }

      if (!fs.existsSync(tempFile)) {
        throw new Error("Completed temporary upload not found");
      }

      if (fs.existsSync(finalFile)) {
        throw new Error("File already exists");
      }

      // Move completed file from temporary storage.
      await fsp.rename(tempFile, finalFile);

      // Update database.
      const stat = fs.statSync(finalFile);

      dbUpsert(valid.name, "file", relative, stat.size);

      console.log(`Tus upload completed: ${relative}/${valid.name}`);
    } catch (error) {
      console.error("Tus completion error:", error);
      throw error;
    }
  },
});

// Forward tus requests to the tus server.
// Authentication is already applied by router.use(authenticateToken).
router.use("/tus", (req, res) => {
  return tusServer.handle(req, res);
});

module.exports = router;
