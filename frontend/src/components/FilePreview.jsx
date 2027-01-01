import { useEffect, useState } from "react";
import { Download, ExternalLink, File, FileText, X } from "lucide-react";

import {
  fetchFileBlob,
  getDownloadUrl,
  getPreviewUrl,
} from "../api/filesApi";

function getExtension(name = "") {
  return name.split(".").pop()?.toLowerCase() || "";
}

export default function FilePreview({ file, folderPath, onClose }) {
  const [previewUrl, setPreviewUrl] = useState("");
  const [documentText, setDocumentText] = useState("");
  const [workbookSheets, setWorkbookSheets] = useState([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const extension = getExtension(file?.name);
  const imageTypes = ["jpg", "jpeg", "png", "gif", "webp", "svg", "bmp"];
  const videoTypes = ["mp4", "webm", "ogg", "mov", "m4v"];
  const audioTypes = ["mp3", "wav", "ogg", "m4a", "aac", "flac"];
  const textTypes = ["txt", "json", "md", "csv", "xml", "log"];
  const isImage = imageTypes.includes(extension);
  const isVideo = videoTypes.includes(extension);
  const isAudio = audioTypes.includes(extension);
  const isPdf = extension === "pdf";
  const isText = textTypes.includes(extension);
  const isWord = extension === "docx";
  const isSpreadsheet = ["xlsx", "xls", "xlsm", "xlsb", "ods"].includes(
    extension,
  );
  const canPreview =
    isImage || isVideo || isAudio || isPdf || isText || isWord || isSpreadsheet;

  useEffect(() => {
    let cancelled = false;

    async function loadPreview() {
      setLoading(true);
      setError("");
      setPreviewUrl("");
      setDocumentText("");
      setWorkbookSheets([]);
      setActiveSheet(0);

      if (!canPreview) {
        setLoading(false);
        return;
      }

      try {
        const url = await getPreviewUrl(file.name, folderPath);

        if (isWord) {
          const mammothModule = await import("mammoth");
          const mammoth = mammothModule.default || mammothModule;
          const blob = await fetchFileBlob(url);
          const result = await mammoth.extractRawText({
            arrayBuffer: await blob.arrayBuffer(),
          });

          if (!cancelled) setDocumentText(result.value);
        }

        if (isSpreadsheet) {
          const xlsxModule = await import("@e965/xlsx");
          const blob = await fetchFileBlob(url);
          const workbook = xlsxModule.read(await blob.arrayBuffer(), {
            type: "array",
          });
          const sheets = workbook.SheetNames.map((name) => ({
            name,
            rows: xlsxModule.utils.sheet_to_json(workbook.Sheets[name], {
              header: 1,
              defval: "",
              raw: false,
            }),
          }));

          if (!cancelled) setWorkbookSheets(sheets);
        }

        if (!cancelled) setPreviewUrl(url);
      } catch (loadError) {
        if (!cancelled) {
          setError(loadError.message || "Unable to load file preview");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadPreview();

    return () => {
      cancelled = true;
    };
  }, [file.name, folderPath, canPreview, isWord, isSpreadsheet]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  async function downloadFile() {
    try {
      const url = await getDownloadUrl(file.name, folderPath);
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (downloadError) {
      setError(downloadError.message || "Unable to download file");
    }
  }

  function openInNewTab() {
    if (previewUrl) {
      window.open(previewUrl, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="file-viewer">
      <header className="file-viewer-header">
        <div className="file-viewer-title">
          <FileText size={20} />
          <div>
            <h2>{file.name}</h2>
            <span>{extension.toUpperCase()} file</span>
          </div>
        </div>

        <div className="file-viewer-actions">
          <button
            type="button"
            title="Open in new tab"
            onClick={openInNewTab}
            disabled={!previewUrl || isWord || isSpreadsheet}
          >
            <ExternalLink size={19} />
            <span>Open in tab</span>
          </button>
          <button type="button" title="Download" onClick={downloadFile}>
            <Download size={19} />
            <span>Download</span>
          </button>
          <button
            type="button"
            className="viewer-close"
            title="Close preview"
            onClick={onClose}
          >
            <X size={23} />
          </button>
        </div>
      </header>

      <main className="file-viewer-content">
        {loading && canPreview && (
          <div className="viewer-unsupported">
            <FileText size={50} />
            <h3>Loading preview...</h3>
          </div>
        )}

        {(!canPreview || (!loading && error)) && (
          <div className="viewer-unsupported">
            <FileText size={65} />
            <h2>{error ? "Unable to open file" : "Preview not supported"}</h2>
            <p>
              {error ||
                "This file type cannot currently be displayed inside the browser."}
            </p>
            <button type="button" onClick={downloadFile}>
              <Download size={18} />
              Download file
            </button>
            {!error && (
              <small>
                You can open the downloaded file using its supported application.
              </small>
            )}
          </div>
        )}

        {!loading && !error && previewUrl && (
          <>
            {isImage && (
              <img
                className="viewer-image"
                src={previewUrl}
                alt={file.name}
                onError={() => setError("Unable to display this image")}
              />
            )}
            {isVideo && (
              <video
                className="viewer-video"
                src={previewUrl}
                controls
                playsInline
                preload="metadata"
                onError={() => setError("Unable to play this video")}
              >
                Your browser does not support video playback.
              </video>
            )}
            {isAudio && (
              <div className="viewer-audio-container">
                <File size={65} />
                <h3>{file.name}</h3>
                <audio
                  src={previewUrl}
                  controls
                  preload="metadata"
                  onError={() => setError("Unable to play this audio")}
                >
                  Your browser does not support audio playback.
                </audio>
              </div>
            )}
            {isPdf && (
              <iframe
                className="viewer-pdf"
                src={previewUrl}
                title={file.name}
              />
            )}
            {isText && (
              <iframe
                className="viewer-text"
                src={previewUrl}
                title={file.name}
              />
            )}
            {isWord && <pre className="viewer-document">{documentText}</pre>}
            {isSpreadsheet && (
              <div className="viewer-spreadsheet">
                <nav className="spreadsheet-tabs" aria-label="Workbook sheets">
                  {workbookSheets.map((sheet, index) => (
                    <button
                      type="button"
                      key={sheet.name}
                      className={index === activeSheet ? "active" : ""}
                      onClick={() => setActiveSheet(index)}
                    >
                      {sheet.name}
                    </button>
                  ))}
                </nav>
                <div className="spreadsheet-table-wrap">
                  {workbookSheets[activeSheet]?.rows.length ? (
                    <table>
                      <tbody>
                        {workbookSheets[activeSheet].rows.map((row, rowIndex) => (
                          <tr key={rowIndex}>
                            {row.map((cell, cellIndex) => (
                              <td key={cellIndex}>{String(cell)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="spreadsheet-empty">This sheet is empty.</p>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
