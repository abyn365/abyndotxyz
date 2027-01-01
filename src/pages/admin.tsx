import { useEffect, useState, useRef } from "react";
import { motion } from "framer-motion";
import Head from "next/head";
import Link from "next/link";
import Script from "next/script";
import { useRouter } from "next/router";
import {
  Activity,
  PlusCircle,
  Database,
  Cloud,
  Layers,
  Music,
  Disc,
  Key,
  Trash2,
  Edit,
  LogOut,
  Upload,
  Copy,
  Check,
  Eye,
  EyeOff,
  AlertCircle,
  Shield,
  X,
  FileText,
  FolderOpen,
  ChevronUp,
  ChevronDown,
  RefreshCw,
} from "lucide-react";
import { PageFooter } from "../components/PageFooter";
import { AdminBadge } from "../components/AdminBadge";
import { parseMarkdown } from "../lib/markdown";
import { matchesAdminUsername } from "../lib/identity";
import type { IpSecurityData } from "../lib/ip-security";
import type { PhotoAlbum } from "../lib/photos";
import type { YouTubeMusicTrack } from "../lib/paxsenix";

interface BlogPost {
  slug: string;
  title: string;
  description: string;
  content: string;
  coverImage?: string;
  tags?: string[];
  published: boolean;
  createdAt: number;
  updatedAt: number;
}

interface Photo {
  id: string;
  url: string;
  description: string;
  aspectRatio: number;
  tags?: string[];
  album?: string;
  music?: {
    title: string;
    artist: string;
    artworkUrl?: string;
    sourceUrl?: string;
    startMs?: number;
  } | null;
  createdAt: number;
  blurDataUrl?: string;
}

interface ModeratedGuestbookEntry {
  id: string;
  name: string;
  message: string;
  timestamp: number;
  authorIp?: string | null;
}

interface ModeratedComment {
  id: string;
  username: string;
  content: string;
  createdAt: number;
  slug: string;
  title: string;
  authorIp?: string | null;
}

interface IpVisit {
  id: number;
  ip: string;
  paths: string[];
  userAgent: string | null;
  visitedAt: number;
  lookupStatus: IpSecurityData["lookupStatus"];
  security: IpSecurityData["security"];
  location: IpSecurityData["location"];
  network: IpSecurityData["network"];
}

interface IpBan {
  ip: string;
  reason: string;
  createdAt: number;
  createdBy: string;
}

interface ServiceStatus {
  status: "online" | "offline" | "disabled" | "warning";
  latency?: number;
  details?: string;
}

interface SystemStatus {
  database?: ServiceStatus;
  r2?: ServiceStatus;
  lanyard?: ServiceStatus;
  lastfm?: ServiceStatus;
  spotify?: ServiceStatus;
  paxsenix?: ServiceStatus;
}

// Rich structural object blueprint for multi-file record persistent histories
interface UploadedFileRecord {
  url: string;
  name: string;
  type?: string;
  uploadedAt: number;
}

export default function AdminDashboard() {
  const router = useRouter();

  // Auth states
  const [authenticated, setAuthenticated] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [csrfToken, setCsrfToken] = useState("");
  const [adminUser, setAdminUser] = useState("");

  // Login form states
  const [usernameInput, setUsernameInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);

  // Dashboard content states
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [postsLoading, setPostsLoading] = useState(true);
  const [status, setStatus] = useState<SystemStatus>({});
  const [statusLoading, setStatusLoading] = useState(true);
  const [discordProfileRefreshing, setDiscordProfileRefreshing] = useState(false);
  const [discordProfileRefreshMessage, setDiscordProfileRefreshMessage] = useState("");
  const [discordProfileRefreshError, setDiscordProfileRefreshError] = useState("");

  // Editor states
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [editorTitle, setEditorTitle] = useState("");
  const [editorSlug, setEditorSlug] = useState("");
  const [editorDesc, setEditorDesc] = useState("");
  const [editorContent, setEditorContent] = useState("");
  const [editorCover, setEditorCover] = useState("");
  const [editorPublished, setEditorPublished] = useState(false);
  const [editorError, setEditorError] = useState("");
  const [editorSaving, setEditorSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "posts" | "status" | "uploader" | "moderation" | "photos" | "badges"
  >("posts");
  const [editorTags, setEditorTags] = useState("");

  // Photos states
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [albums, setAlbums] = useState<PhotoAlbum[]>([]);
  const [albumNameDrafts, setAlbumNameDrafts] = useState<Record<string, string>>({});
  const [albumNameInput, setAlbumNameInput] = useState("");
  const [albumError, setAlbumError] = useState("");
  const [albumSaving, setAlbumSaving] = useState(false);
  const [photosLoading, setPhotosLoading] = useState(true);
  const [editingPhoto, setEditingPhoto] = useState<Photo | null>(null);
  const [isCreatingPhoto, setIsCreatingPhoto] = useState(false);
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoDesc, setPhotoDesc] = useState("");
  const [photoTags, setPhotoTags] = useState("");
  const [photoAspectRatio, setPhotoAspectRatio] = useState("1.0");
  const [photoBlurDataUrl, setPhotoBlurDataUrl] = useState("");
  const [photoAlbum, setPhotoAlbum] = useState("");
  const [photoMusicTitle, setPhotoMusicTitle] = useState("");
  const [photoMusicArtist, setPhotoMusicArtist] = useState("");
  const [photoMusicArtwork, setPhotoMusicArtwork] = useState("");
  const [photoMusicUrl, setPhotoMusicUrl] = useState("");
  const [photoMusicStart, setPhotoMusicStart] = useState("0");
  const [photoMusicQuery, setPhotoMusicQuery] = useState("");
  const [photoMusicResults, setPhotoMusicResults] = useState<YouTubeMusicTrack[]>([]);
  const [photoMusicSearching, setPhotoMusicSearching] = useState(false);
  const [photoMusicSearchError, setPhotoMusicSearchError] = useState("");
  const [photoSaving, setPhotoSaving] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoSuccess, setPhotoSuccess] = useState("");

  // Badges states & interface
  interface Badge {
    id: string;
    title: string;
    imageUrl: string;
    linkUrl?: string;
    size: "88x31" | "80x15";
    order: number;
  }

  const [badges, setBadges] = useState<Badge[]>([]);
  const [badgesLoading, setBadgesLoading] = useState(true);
  const [editingBadge, setEditingBadge] = useState<Badge | null>(null);
  const [isCreatingBadge, setIsCreatingBadge] = useState(false);
  const [badgeTitle, setBadgeTitle] = useState("");
  const [badgeImageUrl, setBadgeImageUrl] = useState("");
  const [badgeLinkUrl, setBadgeLinkUrl] = useState("");
  const [badgeSize, setBadgeSize] = useState<"88x31" | "80x15">("88x31");
  const [badgeSaving, setBadgeSaving] = useState(false);
  const [badgeError, setBadgeError] = useState("");
  const [badgeSuccess, setBadgeSuccess] = useState("");
  const [badgeUploadLoading, setBadgeUploadLoading] = useState(false);

  // Moderation state
  const [blockedUsernames, setBlockedUsernames] = useState<string[]>([]);
  const [blockedWords, setBlockedWords] = useState<string[]>([]);
  const [blockedUsernameInput, setBlockedUsernameInput] = useState("");
  const [blockedWordInput, setBlockedWordInput] = useState("");
  const [moderationSaving, setModerationSaving] = useState(false);
  const [moderationError, setModerationError] = useState("");
  const [moderationSuccess, setModerationSuccess] = useState("");
  const [communityEntries, setCommunityEntries] = useState<ModeratedGuestbookEntry[]>([]);
  const [communityComments, setCommunityComments] = useState<ModeratedComment[]>([]);
  const [communityLoading, setCommunityLoading] = useState(false);
  const [communityError, setCommunityError] = useState("");
  const [ipVisits, setIpVisits] = useState<IpVisit[]>([]);
  const [ipBans, setIpBans] = useState<IpBan[]>([]);
  const [ipBanPage, setIpBanPage] = useState({ page: 1, total: 0, totalPages: 1 });
  const [securityLoading, setSecurityLoading] = useState(false);
  const [securityError, setSecurityError] = useState("");
  const [visitPruning, setVisitPruning] = useState(false);
  const [visitPruneStatus, setVisitPruneStatus] = useState("");
  const [banIpInput, setBanIpInput] = useState("");
  const [banReasonInput, setBanReasonInput] = useState("");
  const [banSaving, setBanSaving] = useState(false);

  // Upgraded structural file record collections
  const [uploadUrls, setUploadUrls] = useState<UploadedFileRecord[]>([]);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  // Turnstile state for admin brute force protection
  const [turnstileToken, setTurnstileToken] = useState("");
  const turnstileContainerRef = useRef<HTMLDivElement>(null);

  // Check auth status
  const checkAuth = async () => {
    try {
      const res = await fetch("/api/auth/status");
      const data = await res.json();
      if (data.success) {
        setCsrfToken(data.csrfToken || "");
        if (data.authenticated && data.user) {
          setAuthenticated(true);
          setAdminUser(data.user.username);
          loadDashboardData();
        } else {
          setAuthenticated(false);
        }
      }
    } catch (e) {
      console.error("Auth check error:", e);
    } finally {
      setAuthLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();
    try {
      const stored = localStorage.getItem("admin_uploaded_urls");
      if (stored) {
        const parsed = JSON.parse(stored);
        // Clean migration normalization pipeline for backward compatibility maps
        const normalized: UploadedFileRecord[] = parsed.map((item: any) => {
          if (typeof item === "string") {
            return {
              url: item,
              name: item.split("/").pop() || "Legacy Uploaded File",
              uploadedAt: Date.now(),
            };
          }
          return item;
        });
        setUploadUrls(normalized);
      }
    } catch (e) {
      console.error("Failed to load uploaded urls:", e);
    }
  }, []);

  // Initialize Turnstile widget for Admin Login screen
  useEffect(() => {
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    if (!siteKey) return;

    let checkInterval: NodeJS.Timeout;

    const initWidget = () => {
      const win = window as any;
      if (win.turnstile && turnstileContainerRef.current) {
        try {
          turnstileContainerRef.current.innerHTML = "";
          win.turnstile.render(turnstileContainerRef.current, {
            sitekey: siteKey,
            callback: (token: string) => {
              setTurnstileToken(token);
            },
          });
        } catch (e) {
          console.error("Turnstile render error:", e);
        }
      }
    };

    if (authenticated) return;

    const win = window as any;
    if (win.turnstile) {
      initWidget();
    } else {
      checkInterval = setInterval(() => {
        if (win.turnstile) {
          initWidget();
          clearInterval(checkInterval);
        }
      }, 500);
    }

    return () => {
      if (checkInterval) clearInterval(checkInterval);
    };
  }, [authenticated]);

  // Clipboard paste listener for Cloud Uploader
  useEffect(() => {
    if (activeTab !== "uploader") return;

    const handleGlobalPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      const filesToUpload: File[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].kind === "file") {
          const file = items[i].getAsFile();
          if (file) {
            const acceptedTypes = ["image/", "video/", "audio/", "application/pdf"];
            const isAccepted = acceptedTypes.some(type => file.type.startsWith(type) || file.type === "image/svg+xml");
            if (isAccepted) {
              const ext = file.name.includes(".") ? "" : `.${file.type.split("/")[1] || "png"}`;
              const fileName = file.name || `clipboard-${Date.now()}${ext}`;
              const newFile = new File([file], fileName, { type: file.type });
              filesToUpload.push(newFile);
            }
          }
        }
      }

      if (filesToUpload.length > 0) {
        setUploadFiles((prev) => [...prev, ...filesToUpload]);
      }
    };

    window.addEventListener("paste", handleGlobalPaste);
    return () => {
      window.removeEventListener("paste", handleGlobalPaste);
    };
  }, [activeTab]);

  const loadDashboardData = () => {
    fetchPosts();
    fetchSystemStatus();
    fetchModerationSettings();
    fetchCommunityContent();
    fetchIpSecurity();
    fetchPhotos();
    fetchBadges();
  };

  const fetchModerationSettings = async () => {
    try {
      const res = await fetch("/api/admin/moderation");
      if (!res.ok) {
        throw new Error(`HTTP error ${res.status}`);
      }
      const data = await res.json();
      if (data.success) {
        setBlockedUsernames(data.blockedUsernames || []);
        setBlockedWords(data.blockedWords || []);
      }
    } catch (e) {
      console.error("Failed to load moderation settings:", e);
    }
  };

  const handleSaveModeration = async (e: React.FormEvent) => {
    e.preventDefault();
    setModerationSaving(true);
    setModerationError("");
    setModerationSuccess("");

    try {
      const res = await fetch("/api/admin/moderation", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          blockedUsernames,
          blockedWords,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setModerationSuccess("Moderation lists updated successfully!");
      } else {
        setModerationError(data.error || "Failed to save blocklists.");
      }
    } catch (err) {
      setModerationError("Server connection error during moderation save.");
    } finally {
      setModerationSaving(false);
    }
  };

  const fetchCommunityContent = async () => {
    setCommunityLoading(true);
    setCommunityError("");
    try {
      const res = await fetch("/api/admin/community");
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
      setCommunityEntries(data.entries || []);
      setCommunityComments(data.comments || []);
    } catch (error) {
      console.error("Failed to load community content:", error);
      setCommunityError("Could not load guestbook entries or blog comments.");
    } finally {
      setCommunityLoading(false);
    }
  };

  const fetchIpSecurity = async (page = ipBanPage.page) => {
    setSecurityLoading(true);
    setSecurityError("");
    try {
      const res = await fetch(`/api/admin/security?page=${page}`);
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
      setIpVisits(data.visits || []);
      setIpBans(data.bans || []);
      setIpBanPage(data.banPage || { page: 1, total: 0, totalPages: 1 });
    } catch (error) {
      console.error("Failed to load IP security records:", error);
      setSecurityError("Could not load visitor security records.");
    } finally {
      setSecurityLoading(false);
    }
  };

  const handleDeleteCommunityContent = async (
    kind: "guestbook" | "comment",
    id: string,
    slug?: string
  ) => {
    if (!confirm(`Delete this ${kind === "guestbook" ? "guestbook entry" : "blog comment"}?`)) return;
    setCommunityError("");
    try {
      const res = await fetch("/api/admin/community", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
        body: JSON.stringify({ kind, id, slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchCommunityContent();
    } catch (error) {
      console.error("Failed to delete community content:", error);
      setCommunityError("Could not delete that item. Refresh and try again.");
    }
  };

  const handleAddIpBan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanSaving(true);
    setSecurityError("");
    try {
      const res = await fetch("/api/admin/security", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
        body: JSON.stringify({ ip: banIpInput, reason: banReasonInput }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
      setBanIpInput("");
      setBanReasonInput("");
      await fetchIpSecurity();
    } catch (error) {
      console.error("Failed to ban IP:", error);
      setSecurityError(error instanceof Error ? error.message : "Could not ban this IP.");
    } finally {
      setBanSaving(false);
    }
  };

  const handleRemoveIpBan = async (ip: string) => {
    if (!confirm(`Remove the site-wide ban for ${ip}?`)) return;
    setSecurityError("");
    try {
      const res = await fetch("/api/admin/security", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
        body: JSON.stringify({ ip }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
      await fetchIpSecurity();
    } catch (error) {
      console.error("Failed to remove IP ban:", error);
      setSecurityError("Could not remove that ban. Refresh and try again.");
    }
  };

  const handlePruneExpiredVisits = async () => {
    if (
      !confirm(
        "Delete only visitor IP visit logs older than 30 days? Recent visit logs, IP bans, VPN cache, and comment or guestbook author IPs will remain."
      )
    ) {
      return;
    }

    setVisitPruning(true);
    setVisitPruneStatus("");
    setSecurityError("");
    try {
      const res = await fetch("/api/admin/security", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", "x-csrf-token": csrfToken },
        body: JSON.stringify({ pruneExpired: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || `HTTP ${res.status}`);
      const deleted = typeof data.deleted === "number" ? data.deleted : 0;
      setVisitPruneStatus(
        `Deleted ${deleted} expired visitor ${deleted === 1 ? "visit log" : "visit logs"}.`
      );
      await fetchIpSecurity();
    } catch (error) {
      console.error("Failed to prune expired visitor logs:", error);
      setSecurityError("Could not delete expired visitor logs. Refresh and try again.");
    } finally {
      setVisitPruning(false);
    }
  };

  const fetchPhotos = async () => {
    setPhotosLoading(true);
    try {
      const [photoResponse, albumResponse] = await Promise.all([
        fetch("/api/photos"),
        fetch("/api/albums"),
      ]);
      const [photoData, albumData] = await Promise.all([
        photoResponse.json(),
        albumResponse.json(),
      ]);
      if (!photoResponse.ok || !photoData.success) {
        throw new Error(photoData.error || "Failed to load photos.");
      }
      if (!albumResponse.ok || !albumData.success) {
        throw new Error(albumData.error || "Failed to load albums.");
      }
      setPhotos(photoData.photos || []);
      setAlbums(albumData.albums || []);
      setAlbumNameDrafts(
        Object.fromEntries(
          (albumData.albums || []).map((album: PhotoAlbum) => [album.slug, album.name])
        )
      );
    } catch (e) {
      console.error("Failed to load gallery data:", e);
    } finally {
      setPhotosLoading(false);
    }
  };

  const handleCreateAlbum = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = albumNameInput.trim();
    if (!name) return;
    setAlbumSaving(true);
    setAlbumError("");
    try {
      const response = await fetch("/api/albums", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({ name }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Could not create album.");
      }
      setAlbumNameInput("");
      await fetchPhotos();
    } catch (error) {
      console.error("Failed to create photo album:", error);
      setAlbumError(error instanceof Error ? error.message : "Could not create album.");
    } finally {
      setAlbumSaving(false);
    }
  };

  const handleSetAlbumCover = async (album: PhotoAlbum, coverPhotoId: string) => {
    setAlbumError("");
    try {
      const response = await fetch("/api/albums", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          ...album,
          coverPhotoId: coverPhotoId || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Could not update album cover.");
      }
      setAlbums((current) =>
        current.map((item) => (item.slug === album.slug ? data.album : item))
      );
    } catch (error) {
      console.error("Failed to update album cover:", error);
      setAlbumError(error instanceof Error ? error.message : "Could not update album cover.");
    }
  };

  const handleRenameAlbum = async (
    event: React.FormEvent,
    album: PhotoAlbum
  ) => {
    event.preventDefault();
    const name = albumNameDrafts[album.slug]?.trim();
    if (!name || name === album.name) return;
    setAlbumError("");
    try {
      const response = await fetch("/api/albums", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({ ...album, name }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Could not rename album.");
      }
      await fetchPhotos();
    } catch (error) {
      console.error("Failed to rename photo album:", error);
      setAlbumError(error instanceof Error ? error.message : "Could not rename album.");
    }
  };

  const handleDeleteAlbum = async (album: PhotoAlbum) => {
    if (!confirm(`Delete “${album.name}” and remove its album assignment from photos?`)) {
      return;
    }
    setAlbumError("");
    try {
      const response = await fetch("/api/albums", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({ slug: album.slug }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Could not delete album.");
      }
      await fetchPhotos();
    } catch (error) {
      console.error("Failed to delete photo album:", error);
      setAlbumError(error instanceof Error ? error.message : "Could not delete album.");
    }
  };

  const fetchBadges = async () => {
    setBadgesLoading(true);
    try {
      const res = await fetch("/api/badges");
      const data = await res.json();
      if (data.success) {
        setBadges(data.badges || []);
      }
    } catch (e) {
      console.error("Failed to load badges", e);
    } finally {
      setBadgesLoading(false);
    }
  };

  const handleOpenEditBadge = (badge: Badge) => {
    setEditingBadge(badge);
    setIsCreatingBadge(false);
    setBadgeTitle(badge.title);
    setBadgeImageUrl(badge.imageUrl);
    setBadgeLinkUrl(badge.linkUrl || "");
    setBadgeSize(badge.size);
    setBadgeError("");
    setBadgeSuccess("");
  };

  const handleOpenCreateBadge = () => {
    setEditingBadge(null);
    setIsCreatingBadge(true);
    setBadgeTitle("");
    setBadgeImageUrl("");
    setBadgeLinkUrl("");
    setBadgeSize("88x31");
    setBadgeError("");
    setBadgeSuccess("");
  };

  const handleCloseBadgeEditor = () => {
    setEditingBadge(null);
    setIsCreatingBadge(false);
    setBadgeTitle("");
    setBadgeImageUrl("");
    setBadgeLinkUrl("");
    setBadgeSize("88x31");
    setBadgeError("");
    setBadgeSuccess("");
  };

  const handleSaveBadges = async (updatedBadgesList: Badge[]) => {
    setBadgeSaving(true);
    setBadgeError("");
    setBadgeSuccess("");
    try {
      const res = await fetch("/api/admin/badges", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({ badges: updatedBadgesList }),
      });
      const data = await res.json();
      if (data.success) {
        setBadgeSuccess("Web badges saved successfully!");
        setBadges(updatedBadgesList);
        handleCloseBadgeEditor();
      } else {
        setBadgeError(data.error || "Failed to save badges");
      }
    } catch (err) {
      console.error("Save badges error:", err);
      setBadgeError("Server connection error during save.");
    } finally {
      setBadgeSaving(false);
    }
  };

  const handleAddOrEditBadgeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!badgeImageUrl.trim()) {
      setBadgeError("Badge Image URL or file upload is required");
      return;
    }

    let updatedList = [...badges];
    if (editingBadge) {
      updatedList = updatedList.map((b) =>
        b.id === editingBadge.id
          ? {
              ...b,
              title: badgeTitle,
              imageUrl: badgeImageUrl,
              linkUrl: badgeLinkUrl || undefined,
              size: badgeSize,
            }
          : b
      );
    } else {
      const newBadge: Badge = {
        id: crypto.randomUUID(),
        title: badgeTitle,
        imageUrl: badgeImageUrl,
        linkUrl: badgeLinkUrl || undefined,
        size: badgeSize,
        order: badges.length,
      };
      updatedList.push(newBadge);
    }

    // Sort to make sure order matches indices
    updatedList = updatedList.map((b, idx) => ({ ...b, order: idx }));

    await handleSaveBadges(updatedList);
  };

  const handleDeleteBadge = async (badgeId: string) => {
    if (!confirm("Are you sure you want to delete this web badge?")) return;

    let updatedList = badges.filter((b) => b.id !== badgeId);
    // Re-index orders
    updatedList = updatedList.map((b, idx) => ({ ...b, order: idx }));

    await handleSaveBadges(updatedList);
  };

  const handleMoveBadge = async (index: number, direction: "up" | "down") => {
    if (direction === "up" && index === 0) return;
    if (direction === "down" && index === badges.length - 1) return;

    const targetIndex = direction === "up" ? index - 1 : index + 1;
    const updatedList = [...badges];
    
    // Swap elements
    const temp = updatedList[index];
    updatedList[index] = updatedList[targetIndex];
    updatedList[targetIndex] = temp;

    // Re-assign order based on array index
    const reorderedList = updatedList.map((b, idx) => ({ ...b, order: idx }));

    await handleSaveBadges(reorderedList);
  };

  const handleBadgeImageUpload = async (file: File) => {
    setBadgeUploadLoading(true);
    setBadgeError("");
    setBadgeSuccess("");
    try {
      const isR2Configured = status.r2?.status === "online";
      
      if (isR2Configured) {
        const payload = await readFileAsBase64(file);
        const res = await fetch("/api/blog/upload", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-csrf-token": csrfToken,
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (data.success && data.url) {
          setBadgeImageUrl(data.url);
          setBadgeSuccess("Image uploaded to R2 successfully!");
        } else {
          setBadgeError(data.error || "Failed to upload image to R2.");
        }
      } else {
        // Fallback: Convert to base64 Data URL and use directly
        const payload = await readFileAsBase64(file);
        const dataUrl = `data:${payload.fileType};base64,${payload.fileContent}`;
        setBadgeImageUrl(dataUrl);
        setBadgeSuccess("Converted image to Data URL successfully!");
      }
    } catch (err: any) {
      console.error("Badge upload error:", err);
      setBadgeError(err.message || "Failed to process image upload.");
    } finally {
      setBadgeUploadLoading(false);
    }
  };

  const handleOpenEditPhoto = (photo: Photo) => {
    setEditingPhoto(photo);
    setIsCreatingPhoto(false);
    setPhotoUrl(photo.url);
    setPhotoDesc(photo.description);
    setPhotoTags(photo.tags ? photo.tags.join(", ") : "");
    setPhotoAspectRatio(photo.aspectRatio.toString());
    setPhotoBlurDataUrl(photo.blurDataUrl || "");
    setPhotoAlbum(photo.album || "");
    setPhotoMusicTitle(photo.music?.title || "");
    setPhotoMusicArtist(photo.music?.artist || "");
    setPhotoMusicArtwork(photo.music?.artworkUrl || "");
    setPhotoMusicUrl(photo.music?.sourceUrl || "");
    setPhotoMusicStart(String(photo.music?.startMs || 0));
    setPhotoMusicQuery("");
    setPhotoMusicResults([]);
    setPhotoMusicSearchError("");
    setPhotoError("");
    setPhotoSuccess("");
  };

  const handleOpenCreatePhoto = () => {
    setEditingPhoto(null);
    setIsCreatingPhoto(true);
    setPhotoUrl("");
    setPhotoDesc("");
    setPhotoTags("");
    setPhotoAspectRatio("1.0");
    setPhotoBlurDataUrl("");
    setPhotoAlbum("");
    setPhotoMusicTitle("");
    setPhotoMusicArtist("");
    setPhotoMusicArtwork("");
    setPhotoMusicUrl("");
    setPhotoMusicStart("0");
    setPhotoMusicQuery("");
    setPhotoMusicResults([]);
    setPhotoMusicSearchError("");
    setPhotoError("");
    setPhotoSuccess("");
  };

  const handleClosePhotoEditor = () => {
    setEditingPhoto(null);
    setIsCreatingPhoto(false);
    setPhotoBlurDataUrl("");
    setPhotoAlbum("");
    setPhotoMusicTitle("");
    setPhotoMusicArtist("");
    setPhotoMusicArtwork("");
    setPhotoMusicUrl("");
    setPhotoMusicStart("0");
    setPhotoMusicQuery("");
    setPhotoMusicResults([]);
    setPhotoMusicSearchError("");
    setPhotoError("");
    setPhotoSuccess("");
  };

  const handleSearchPhotoMusic = async (event: React.FormEvent) => {
    event.preventDefault();
    const query = photoMusicQuery.trim();
    if (!query) return;
    setPhotoMusicSearching(true);
    setPhotoMusicSearchError("");
    try {
      const response = await fetch(
        `/api/music-search?q=${encodeURIComponent(query)}`
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Music search is unavailable.");
      }
      setPhotoMusicResults(data.tracks || []);
      if (!data.tracks?.length) setPhotoMusicSearchError("No matching tracks found.");
    } catch (error) {
      console.error("Photo music search failed:", error);
      setPhotoMusicSearchError(
        error instanceof Error ? error.message : "Music search is unavailable."
      );
    } finally {
      setPhotoMusicSearching(false);
    }
  };

  const handleSelectPhotoMusic = (track: YouTubeMusicTrack) => {
    setPhotoMusicTitle(track.title);
    setPhotoMusicArtist(track.artist);
    setPhotoMusicArtwork(track.thumbnail);
    setPhotoMusicUrl(
      `https://music.youtube.com/watch?v=${encodeURIComponent(track.videoId)}`
    );
    setPhotoMusicSearchError("");
  };

  const autoDetectAspectRatio = (url: string) => {
    if (!url) return;
    
    // Support relative paths by resolving them to the current origin
    const resolvedUrl = url.startsWith("http") ? url : window.location.origin + url;
    
    const img = new Image();
    // Do not set crossOrigin initially to ensure the image loads even if CORS is restricted,
    // allowing us to always detect the aspect ratio.
    img.onload = () => {
      if (img.naturalWidth && img.naturalHeight) {
        const ratio = img.naturalWidth / img.naturalHeight;
        setPhotoAspectRatio(ratio.toFixed(3));

        // Attempt to generate the blur placeholder as a best effort (requires CORS)
        const corsImg = new Image();
        corsImg.crossOrigin = "anonymous";
        corsImg.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = 8;
            canvas.height = 8;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(corsImg, 0, 0, 8, 8);
              const base64 = canvas.toDataURL("image/jpeg", 0.6);
              setPhotoBlurDataUrl(base64);
            }
          } catch (err) {
            console.warn("CORS limitation prevented client-side placeholder generation:", err);
          }
        };
        corsImg.src = resolvedUrl;
      }
    };
    img.onerror = (err) => {
      console.error("Failed to load image for aspect ratio detection:", err);
    };
    img.src = resolvedUrl;
  };


  const handleSavePhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoUrl.trim()) {
      setPhotoError("Photo URL is required.");
      return;
    }

    setPhotoSaving(true);
    setPhotoError("");
    setPhotoSuccess("");

    const payload = {
      id: isCreatingPhoto ? undefined : editingPhoto?.id,
      url: photoUrl.trim(),
      description: photoDesc.trim(),
      aspectRatio: parseFloat(photoAspectRatio) || 1.0,
      tags: photoTags.split(",").map(t => t.trim()).filter(Boolean),
      album: photoAlbum.trim() || undefined,
      music: photoMusicTitle.trim() && photoMusicArtist.trim()
        ? {
            title: photoMusicTitle.trim(),
            artist: photoMusicArtist.trim(),
            artworkUrl: photoMusicArtwork.trim() || undefined,
            sourceUrl: photoMusicUrl.trim() || undefined,
            startMs: Math.max(0, Number(photoMusicStart) || 0),
          }
        : null,
      createdAt: isCreatingPhoto ? Date.now() : editingPhoto?.createdAt,
      blurDataUrl: photoBlurDataUrl || editingPhoto?.blurDataUrl,
    };

    try {
      const res = await fetch("/api/photos", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setPhotoSuccess(isCreatingPhoto ? "Photo added successfully!" : "Photo updated successfully!");
        fetchPhotos();
        handleClosePhotoEditor();
      } else {
        setPhotoError(data.error || "Failed to save photo.");
      }
    } catch (err: any) {
      setPhotoError(err.message || "Error saving photo.");
    } finally {
      setPhotoSaving(false);
    }
  };

  const handleDeletePhoto = async (id: string) => {
    if (!confirm("Are you sure you want to delete this photo?")) return;
    try {
      const res = await fetch("/api/photos", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (data.success) {
        fetchPhotos();
      } else {
        alert(data.error || "Failed to delete photo.");
      }
    } catch (err: any) {
      alert("Error deleting photo.");
    }
  };

  const fetchPosts = async () => {
    setPostsLoading(true);
    try {
      const res = await fetch("/api/blog");
      const data = await res.json();
      if (data.success) {
        setPosts(data.posts);
      }
    } catch (e) {
      console.error("Failed to load posts", e);
    } finally {
      setPostsLoading(false);
    }
  };

  const fetchSystemStatus = async () => {
    setStatusLoading(true);
    try {
      const res = await fetch("/api/admin/status");
      const data = await res.json();
      if (data.success) {
        setStatus(data.status);
      }
    } catch (e) {
      console.error("Failed to load status details", e);
    } finally {
      setStatusLoading(false);
    }
  };

  const handleDiscordProfileRefresh = async () => {
    setDiscordProfileRefreshing(true);
    setDiscordProfileRefreshMessage("");
    setDiscordProfileRefreshError("");

    try {
      const res = await fetch("/api/discord-profile", {
        method: "POST",
        headers: { "x-csrf-token": csrfToken },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }

      setDiscordProfileRefreshMessage(
        `Discord profile data refreshed at ${new Date(data.refreshedAt).toLocaleTimeString()}.`
      );
    } catch (error) {
      console.error("Failed to refresh Discord profile data:", error);
      setDiscordProfileRefreshError(
        error instanceof Error ? error.message : "Could not refresh Discord profile data."
      );
    } finally {
      setDiscordProfileRefreshing(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput || !passwordInput) {
      setLoginError("Please enter username and password.");
      return;
    }

    if (!turnstileToken) {
      setLoginError("Please complete the security challenge.");
      return;
    }

    setLoginLoading(true);
    setLoginError("");

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          username: usernameInput,
          password: passwordInput,
          token: turnstileToken,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setUsernameInput("");
        setPasswordInput("");
        setAuthenticated(true);
        await checkAuth();
      } else {
        setLoginError(data.error || "Authentication failed.");
        const win = window as any;
        if (win.turnstile) win.turnstile.reset();
        setTurnstileToken("");
      }
    } catch {
      setLoginError("Connection error.");
      const win = window as any;
      if (win.turnstile) win.turnstile.reset();
      setTurnstileToken("");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        headers: {
          "x-csrf-token": csrfToken,
        },
      });
      const data = await res.json();
      if (data.success) {
        setAuthenticated(false);
        setCsrfToken(data.csrfToken || "");
      }
    } catch (e) {
      console.error("Logout failed", e);
    }
  };

  const handleOpenEdit = (post: BlogPost) => {
    setEditingPost(post);
    setIsCreating(false);
    setEditorTitle(post.title);
    setEditorSlug(post.slug);
    setEditorDesc(post.description);
    setEditorContent(post.content);
    setEditorCover(post.coverImage || "");
    setEditorTags(post.tags ? post.tags.join(", ") : "");
    setEditorPublished(post.published);
    setEditorError("");
  };

  const handleOpenCreate = () => {
    setEditingPost(null);
    setIsCreating(true);
    setEditorTitle("");
    setEditorSlug("");
    setEditorDesc("");
    setEditorContent("");
    setEditorCover("");
    setEditorTags("");
    setEditorPublished(false);
    setEditorError("");
  };

  const handleCloseEditor = () => {
    setEditingPost(null);
    setIsCreating(false);
    setEditorError("");
  };

  const handleSavePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editorTitle.trim() || !editorSlug.trim() || !editorContent.trim()) {
      setEditorError("Title, Slug, and Content are required.");
      return;
    }

    setEditorSaving(true);
    setEditorError("");

    const url = isCreating ? "/api/blog" : `/api/blog/${editingPost?.slug}`;
    const method = isCreating ? "POST" : "PUT";

    const payload = {
      title: editorTitle.trim(),
      slug: editorSlug.trim().toLowerCase(),
      description: editorDesc.trim(),
      content: editorContent.trim(),
      coverImage: editorCover.trim(),
      tags: editorTags.split(",").map((t) => t.trim()).filter(Boolean),
      published: editorPublished,
    };

    try {
      const res = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (data.success) {
        fetchPosts();
        handleCloseEditor();
      } else {
        setEditorError(data.error || "Failed to save post");
      }
    } catch {
      setEditorError("Network error. Please try again.");
    } finally {
      setEditorSaving(false);
    }
  };

  const handleDeletePost = async (slug: string) => {
    if (!confirm(`Are you sure you want to delete post "${slug}"?`)) return;

    try {
      const res = await fetch(`/api/blog/${slug}`, {
        method: "DELETE",
        headers: {
          "x-csrf-token": csrfToken,
        },
      });
      const data = await res.json();
      if (data.success) {
        fetchPosts();
      } else {
        alert(data.error || "Delete failed");
      }
    } catch {
      alert("Network error deleting post");
    }
  };

  const readFileAsBase64 = (
    file: File
  ): Promise<{ fileName: string; fileType: string; fileContent: string }> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64Content = (reader.result as string).split(",")[1];
        resolve({
          fileName: file.name,
          fileType: file.type,
          fileContent: base64Content,
        });
      };
      reader.onerror = () =>
        reject(new Error(`Failed to read file ${file.name}`));
      reader.readAsDataURL(file);
    });
  };

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (uploadFiles.length === 0) return;

    setUploadLoading(true);
    setUploadError("");

    try {
      const base64Files = await Promise.all(uploadFiles.map(readFileAsBase64));

      const res = await fetch("/api/blog/upload", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrfToken,
        },
        body: JSON.stringify({
          files: base64Files,
        }),
      });
      const data = await res.json();
      if (data.success && data.files) {
        const newRecords: UploadedFileRecord[] = data.files.map((f: any) => ({
          url: f.url,
          name: f.name || f.url.split("/").pop() || "Uploaded File",
          type: f.type,
          uploadedAt: Date.now(),
        }));

        setUploadUrls((prev) => {
          const updated = [...newRecords, ...prev];
          localStorage.setItem("admin_uploaded_urls", JSON.stringify(updated));
          return updated;
        });
        setUploadFiles([]);
      } else {
        setUploadError(data.error || "File upload failed");
      }
    } catch (err: any) {
      console.error("Upload error:", err);
      setUploadError(err.message || "Server connection error during upload");
    } finally {
      setUploadLoading(false);
    }
  };

  // Dedicated single index deletion interface for historical entries
  const handleDeleteHistoryItem = (indexToRemove: number) => {
    setUploadUrls((prev) => {
      const updated = prev.filter((_, idx) => idx !== indexToRemove);
      localStorage.setItem("admin_uploaded_urls", JSON.stringify(updated));
      return updated;
    });
  };

  // Synchronous string parser to isolate source extensions for high-performance media matching
  const getFileExtension = (url: string): string => {
    try {
      const cleanUrl = url.split("?")[0];
      return cleanUrl.split(".").pop()?.toLowerCase() || "";
    } catch {
      return "";
    }
  };

  const getStatusColor = (
    sStatus?: "online" | "offline" | "disabled" | "warning"
  ) => {
    switch (sStatus) {
      case "online":
        return "bg-green-500 text-green-100 border-green-500/20";
      case "warning":
        return "bg-amber-500 text-amber-100 border-amber-500/20";
      case "offline":
        return "bg-red-500 text-red-100 border-red-500/20";
      case "disabled":
      default:
        return "bg-neutral-600 text-neutral-300 border-neutral-600/10";
    }
  };

  if (authLoading) {
    return (
      <main className="min-h-screen">
        <div className="mx-auto max-w-3xl px-4 pt-24 text-center text-sm text-[var(--text-secondary)]">
          Checking administrator status...
        </div>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <>
        <Head>
          <title>Admin Login · abyn</title>
        </Head>
        <main className="min-h-screen pb-16">
          <div className="mx-auto max-w-md px-4 pt-24">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="space-y-6 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-8 shadow-[var(--card-shadow)]"
            >
              <div className="space-y-2 text-center">
                <Key className="mx-auto h-10 w-10 text-[var(--text-primary)]" />
                <h1 className="font-display text-2xl font-black text-[var(--text-primary)]">
                  Admin Access
                </h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  Secure area for managing posts and reviewing health checks
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                    placeholder="e.g. admin"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2.5 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                    placeholder="••••••••"
                  />
                </div>

                {!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && (
                  <p role="status" className="text-xs text-[var(--text-error)]">
                    Login verification is currently unavailable.
                  </p>
                )}
                <div className="flex justify-center py-1">
                  <div
                    id="admin-turnstile-container"
                    ref={turnstileContainerRef}
                    className="flex w-full scale-90 justify-center sm:scale-100"
                  />
                </div>

                {loginError && (
                  <p className="text-xs font-semibold text-red-400">
                    {loginError}
                  </p>
                )}

                <Script
                  src="https://challenges.cloudflare.com/turnstile/v0/api.js"
                  strategy="lazyOnload"
                />

                <button
                  type="submit"
                  disabled={loginLoading}
                  className="w-full rounded-xl bg-[var(--accent)] py-2.5 text-xs font-bold uppercase tracking-wider text-[var(--accent-text)] transition-colors hover:opacity-90"
                >
                  {loginLoading ? "Verifying..." : "Access Dashboard"}
                </button>
              </form>
            </motion.div>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <Head>
        <title>Admin Dashboard · abyn</title>
      </Head>

      <main className="relative min-h-screen min-w-0 pb-16">
        <div className="mx-auto w-full max-w-4xl min-w-0 px-4 pt-8 sm:px-6 sm:pt-12 lg:px-8">
          {/* Header */}
          <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h1 className="font-display text-3xl font-black text-[var(--text-primary)]">
                Admin Panel
              </h1>
              <p className="text-xs text-[var(--text-secondary)]">
                Signed in as {adminUser} <AdminBadge />
              </p>
            </div>

            <button
              onClick={handleLogout}
              className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-400 transition-all hover:bg-red-500/15 sm:self-center"
            >
              <LogOut className="h-3.5 w-3.5" /> LOGOUT
            </button>
          </div>

          {/* Navigation Tabs */}
          <div className="-mx-4 mb-6 flex min-w-0 gap-4 overflow-x-auto overscroll-x-contain border-b border-[var(--card-border)] px-4 sm:mx-0 sm:gap-6 sm:overflow-visible sm:px-0">
            <button
              onClick={() => {
                setActiveTab("posts");
                handleCloseEditor();
              }}
              className={`min-h-11 shrink-0 whitespace-nowrap pb-2.5 text-xs font-bold uppercase tracking-wider ${
                activeTab === "posts"
                  ? "border-b-2 border-[var(--accent)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Manage Posts
            </button>
            <button
              onClick={() => {
                setActiveTab("status");
                handleCloseEditor();
                fetchSystemStatus();
              }}
              className={`min-h-11 shrink-0 whitespace-nowrap pb-2.5 text-xs font-bold uppercase tracking-wider ${
                activeTab === "status"
                  ? "border-b-2 border-[var(--accent)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Status Monitor
            </button>
            <button
              onClick={() => {
                setActiveTab("uploader");
                handleCloseEditor();
              }}
              className={`min-h-11 shrink-0 whitespace-nowrap pb-2.5 text-xs font-bold uppercase tracking-wider ${
                activeTab === "uploader"
                  ? "border-b-2 border-[var(--accent)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Cloud Uploader
            </button>
            <button
              onClick={() => {
                setActiveTab("moderation");
                handleCloseEditor();
                fetchModerationSettings();
              }}
              className={`min-h-11 shrink-0 whitespace-nowrap pb-2.5 text-xs font-bold uppercase tracking-wider ${
                activeTab === "moderation"
                  ? "border-b-2 border-[var(--accent)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Moderation
            </button>
            <button
              onClick={() => {
                setActiveTab("photos");
                handleCloseEditor();
                handleClosePhotoEditor();
                fetchPhotos();
              }}
              className={`min-h-11 shrink-0 whitespace-nowrap pb-2.5 text-xs font-bold uppercase tracking-wider ${
                activeTab === "photos"
                  ? "border-b-2 border-[var(--accent)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Photos Gallery
            </button>
            <button
              onClick={() => {
                setActiveTab("badges");
                handleCloseEditor();
                handleClosePhotoEditor();
                handleCloseBadgeEditor();
                fetchBadges();
              }}
              className={`min-h-11 shrink-0 whitespace-nowrap pb-2.5 text-xs font-bold uppercase tracking-wider ${
                activeTab === "badges"
                  ? "border-b-2 border-[var(--accent)] text-[var(--text-primary)]"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              Web Badges
            </button>
          </div>

          {/* TAB 1: POSTS EDITOR AND MANAGEMENT */}
          {activeTab === "posts" && (
            <div className="space-y-6">
              {!isCreating && !editingPost ? (
                <>
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      Blog articles
                    </h2>
                    <button
                      onClick={handleOpenCreate}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent-text)] transition-opacity hover:opacity-90"
                    >
                      <PlusCircle className="h-4 w-4" /> Create Article
                    </button>
                  </div>

                  {postsLoading ? (
                    <div className="space-y-3">
                      {Array.from({ length: 3 }).map((_, i) => (
                        <div
                          key={i}
                          className="flex items-center justify-between gap-4 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 animate-pulse"
                        >
                          <div className="min-w-0 flex-1 space-y-2">
                            <div className="h-4 w-1/3 rounded bg-white/5" />
                            <div className="h-3.5 w-1/2 rounded bg-white/5" />
                          </div>
                          <div className="h-8 w-24 rounded bg-white/5" />
                        </div>
                      ))}
                    </div>
                  ) : posts.length === 0 ? (
                    <div className="rounded-xl border border-[var(--card-border)] bg-black/10 p-12 text-center text-xs italic text-[var(--text-secondary)]">
                      No blog posts. Create one to begin!
                    </div>
                  ) : (
                    <div className="grid gap-3">
                      {posts.map((post) => (
                        <div
                          key={post.slug}
                          className="flex min-w-0 flex-col gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 transition-all hover:shadow-[var(--card-shadow)] sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="truncate font-display text-sm font-bold text-[var(--text-primary)]">
                                {post.title}
                              </h3>
                              <span className="break-all font-mono text-[10px] text-[var(--text-secondary)]">
                                ({post.slug})
                              </span>
                              {post.published ? (
                                <span className="py-0.2 flex items-center gap-0.5 rounded border border-green-500/20 bg-green-500/10 px-1 text-[8px] font-bold uppercase tracking-wider text-green-500">
                                  <Eye className="h-2 w-2" /> Live
                                </span>
                              ) : (
                                <span className="py-0.2 flex items-center gap-0.5 rounded border border-amber-500/20 bg-amber-500/10 px-1 text-[8px] font-bold uppercase tracking-wider text-amber-500">
                                  <EyeOff className="h-2 w-2" /> Draft
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                              {post.description}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-auto">
                            <button
                              onClick={() => handleOpenEdit(post)}
                              aria-label="Edit post"
                              className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--card-border)] bg-black/10 text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                              title="Edit post"
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeletePost(post.slug)}
                              aria-label="Delete post"
                              className="flex h-11 w-11 items-center justify-center rounded-lg border border-red-500/10 bg-red-500/5 text-red-400 transition-colors hover:bg-red-500/10"
                              title="Delete post"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-5 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 sm:p-6"
                >
                  <div className="flex items-center justify-between border-b border-[var(--card-border)] pb-3">
                    <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                      {isCreating
                        ? "New Blog Article"
                        : `Edit Article: ${editingPost?.title}`}
                    </h2>
                    <button
                      onClick={handleCloseEditor}
                      className="text-xs font-bold uppercase text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Cancel
                    </button>
                  </div>

                  <form onSubmit={handleSavePost} className="space-y-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Title
                        </label>
                        <input
                          type="text"
                          required
                          value={editorTitle}
                          onChange={(e) => setEditorTitle(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                          placeholder="e.g. My Coding Journey"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Slug (URL-friendly)
                        </label>
                        <input
                          type="text"
                          required
                          disabled={!isCreating}
                          value={editorSlug}
                          onChange={(e) => setEditorSlug(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none disabled:opacity-50 sm:text-sm"
                          placeholder="e.g. my-coding-journey"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Description (Snippet)
                      </label>
                      <input
                        type="text"
                        value={editorDesc}
                        onChange={(e) => setEditorDesc(e.target.value)}
                        className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                        placeholder="Short summary of this article..."
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Cover Image URL
                      </label>
                      <input
                        type="text"
                        value={editorCover}
                        onChange={(e) => setEditorCover(e.target.value)}
                        className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                        placeholder="https://..."
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Tags (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={editorTags}
                        onChange={(e) => setEditorTags(e.target.value)}
                        className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                        placeholder="e.g. tech, coding, news"
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="flex flex-col space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Markdown Content
                        </label>
                        <textarea
                          required
                          rows={12}
                          value={editorContent}
                          onChange={(e) => setEditorContent(e.target.value)}
                          className="w-full flex-1 resize-none rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 font-mono text-xs text-[var(--text-primary)] focus:outline-none"
                          placeholder="# Write article here..."
                        />
                      </div>

                      <div className="flex max-h-[300px] flex-col space-y-1.5 overflow-hidden sm:max-h-[370px]">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Live Render Preview
                        </label>
                        <div className="prose prose-neutral dark:prose-invert w-full max-w-none flex-1 overflow-y-auto rounded-xl border border-[var(--card-border)] bg-black/5 p-3 text-left">
                          {editorContent.trim() ? (
                            <div
                              dangerouslySetInnerHTML={{
                                __html: parseMarkdown(editorContent),
                              }}
                            />
                          ) : (
                            <p className="text-xs italic text-[var(--text-secondary)]">
                              Type something in markdown to see preview...
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 pt-2">
                      <input
                        type="checkbox"
                        id="published"
                        checked={editorPublished}
                        onChange={(e) => setEditorPublished(e.target.checked)}
                        className="h-4 w-4 rounded border-[var(--card-border)] bg-black/10 accent-[var(--accent)]"
                      />
                      <label
                        htmlFor="published"
                        className="cursor-pointer text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]"
                      >
                        Publish Immediately
                      </label>
                    </div>

                    {editorError && (
                      <p className="text-xs font-semibold text-red-400">
                        {editorError}
                      </p>
                    )}

                    <div className="flex justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={handleCloseEditor}
                        className="rounded-xl border border-[var(--card-border)] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={editorSaving}
                        className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[var(--accent-text)] transition-colors hover:opacity-90"
                      >
                        {editorSaving ? "Saving..." : "Save Post"}
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </div>
          )}

          {/* TAB 2: SYSTEM HEALTH MONITOR */}
          {activeTab === "status" && (
            <div className="space-y-6">
              <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                  <Activity className="h-4 w-4" /> Endpoint diagnostics
                </h2>
                <button
                  type="button"
                  onClick={fetchSystemStatus}
                  className="min-h-11 w-full rounded-lg border border-[var(--card-border)] bg-black/10 px-3 py-1.5 text-xs font-bold text-[var(--text-secondary)] transition-colors motion-reduce:transition-none hover:text-[var(--text-primary)] active:bg-black/20 sm:w-auto"
                >
                  Refresh Health Checks
                </button>
              </div>

              <section className="flex flex-col gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)] sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                    Discord profile cache
                  </h3>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    Refresh profile, collectible, and profile effect data used by the site.
                    Manual refreshes are limited to one per minute.
                  </p>
                  {discordProfileRefreshMessage && (
                    <p role="status" aria-live="polite" className="text-xs text-green-400">
                      {discordProfileRefreshMessage}
                    </p>
                  )}
                  {discordProfileRefreshError && (
                    <p role="alert" className="text-xs text-red-400">
                      {discordProfileRefreshError}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleDiscordProfileRefresh()}
                  disabled={discordProfileRefreshing}
                  className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg border border-[var(--card-border)] bg-black/10 px-3 text-xs font-bold text-[var(--text-secondary)] transition-colors motion-reduce:transition-none hover:text-[var(--text-primary)] active:bg-black/20 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                >
                  <RefreshCw aria-hidden="true" className="h-4 w-4" />
                  {discordProfileRefreshing ? "Refreshing profile..." : "Refresh profile data"}
                </button>
              </section>

              {statusLoading ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 animate-pulse h-28"
                    >
                      <div className="flex items-center justify-between">
                        <div className="h-4 w-1/3 rounded bg-white/5" />
                        <div className="h-4 w-12 rounded bg-white/5" />
                      </div>
                      <div className="h-3.5 w-1/2 rounded bg-white/5" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)]">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                        <Database className="h-4 w-4 text-[var(--text-secondary)]" />{" "}
                        Local SQLite Database
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${getStatusColor(
                          status.database?.status
                        )}`}
                      >
                        {status.database?.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-[var(--text-secondary)]">
                        {status.database?.details}
                      </p>
                      {status.database?.latency !== undefined && (
                        <p className="font-mono text-[10px] text-green-400">
                          Response: {status.database.latency}ms
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)]">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                        <Cloud className="h-4 w-4 text-[var(--text-secondary)]" />{" "}
                        R2 cloud storage
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${getStatusColor(
                          status.r2?.status
                        )}`}
                      >
                        {status.r2?.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <p className="overflow-hidden text-ellipsis text-xs text-[var(--text-secondary)]">
                        {status.r2?.details}
                      </p>
                      {status.r2?.latency !== undefined && (
                        <p className="font-mono text-[10px] text-green-400">
                          Response: {status.r2.latency}ms
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)]">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                        <Layers className="h-4 w-4 text-[var(--text-secondary)]" />{" "}
                        Lanyard REST (Discord)
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${getStatusColor(
                          status.lanyard?.status
                        )}`}
                      >
                        {status.lanyard?.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-[var(--text-secondary)]">
                        {status.lanyard?.details}
                      </p>
                      {status.lanyard?.latency !== undefined && (
                        <p className="font-mono text-[10px] text-green-400">
                          Ping: {status.lanyard.latency}ms
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)]">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                        <Music className="h-4 w-4 text-[var(--text-secondary)]" />{" "}
                        Last.fm API Endpoint
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${getStatusColor(
                          status.lastfm?.status
                        )}`}
                      >
                        {status.lastfm?.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-[var(--text-secondary)]">
                        {status.lastfm?.details}
                      </p>
                      {status.lastfm?.latency !== undefined && (
                        <p className="font-mono text-[10px] text-green-400">
                          Ping: {status.lastfm.latency}ms
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)]">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                        <Disc className="h-4 w-4 text-[var(--text-secondary)]" />{" "}
                        Spotify Accounts Auth
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${getStatusColor(
                          status.spotify?.status
                        )}`}
                      >
                        {status.spotify?.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-[var(--text-secondary)]">
                        {status.spotify?.details}
                      </p>
                      {status.spotify?.latency !== undefined && (
                        <p className="font-mono text-[10px] text-green-400">
                          Ping: {status.spotify.latency}ms
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-3 rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)]">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2 font-display text-sm font-bold text-[var(--text-primary)]">
                        <Key className="h-4 w-4 text-[var(--text-secondary)]" />{" "}
                        Paxsenix Media Resolver
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${getStatusColor(
                          status.paxsenix?.status
                        )}`}
                      >
                        {status.paxsenix?.status}
                      </span>
                    </div>
                    <div className="space-y-1">
                      <p className="text-xs text-[var(--text-secondary)]">
                        {status.paxsenix?.details}
                      </p>
                      {status.paxsenix?.latency !== undefined && (
                        <p className="font-mono text-[10px] text-green-400">
                          Ping: {status.paxsenix.latency}ms
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: CLOUD UPLOADER */}
          {activeTab === "uploader" && (
            <div className="space-y-6">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                R2 bucket asset upload
              </h2>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-6 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-6 shadow-[var(--card-shadow)]"
              >
                <form onSubmit={handleFileUpload} className="space-y-4">
                  <div className="relative cursor-pointer rounded-xl border-2 border-dashed border-[var(--card-border)] bg-black/5 p-8 text-center transition-colors hover:bg-black/10">
                    <input
                      type="file"
                      multiple
                      accept="image/*,image/svg+xml,video/*,audio/*,application/pdf"
                      onChange={(e) =>
                        setUploadFiles(Array.from(e.target.files || []))
                      }
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                    <Upload className="mx-auto mb-2 h-10 w-10 text-[var(--text-secondary)]" />
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      {uploadFiles.length > 0
                        ? `${uploadFiles.length} file(s) selected: ${uploadFiles
                            .map((f) => f.name)
                            .join(", ")
                            .substring(0, 60)}${
                            uploadFiles.map((f) => f.name).join(", ").length >
                            60
                              ? "..."
                              : ""
                          }`
                        : "Click or drag files here to select"}
                    </p>
                    <p className="mt-1 text-[10px] text-[var(--text-secondary)]">
                      {uploadFiles.length > 0
                        ? `Total size: ${(
                            uploadFiles.reduce((acc, f) => acc + f.size, 0) /
                            1024 /
                            1024
                          ).toFixed(2)} MB`
                        : "Supports images, gifs, audio, videos, and PDFs up to 50MB (bulk allowed)"}
                    </p>
                  </div>

                  {uploadError && (
                    <p className="text-xs font-semibold text-red-400">
                      {uploadError}
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={uploadLoading || uploadFiles.length === 0}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-bold text-[var(--accent-text)] transition-opacity hover:opacity-90 disabled:opacity-50"
                    >
                      {uploadLoading ? "Uploading to R2..." : "Upload files"}
                    </button>
                  </div>
                </form>

                {uploadUrls.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="space-y-3 rounded-xl border border-green-500/10 bg-green-500/5 p-4"
                  >
                    <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider">
                      <span className="flex items-center gap-1.5 text-green-400">
                        <Check className="h-4 w-4" /> Persistent History Archive
                        ({uploadUrls.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            confirm(
                              "Clear all items from your persistent history?"
                            )
                          ) {
                            setUploadUrls([]);
                            localStorage.removeItem("admin_uploaded_urls");
                          }
                        }}
                        className="cursor-pointer text-[10px] text-red-400 transition-colors hover:text-red-300"
                      >
                        Clear All History
                      </button>
                    </div>

                    {/* Persistent Media History Feed Grid Stack */}
                    <div className="scrollbar-thin max-h-[500px] space-y-3 overflow-y-auto pr-1">
                      {uploadUrls.map((record, idx) => {
                        const fileExt = getFileExtension(record.url);
                        const isImg = [
                          "jpg",
                          "jpeg",
                          "png",
                          "webp",
                          "gif",
                          "svg",
                          "avif",
                        ].includes(fileExt);
                        const isVid = ["mp4", "webm", "ogg", "mov"].includes(
                          fileExt
                        );
                        const isAud = ["mp3", "wav", "flac", "m4a"].includes(
                          fileExt
                        );

                        return (
                          <div
                            key={`${record.url}-${idx}`}
                            className="flex items-center gap-3 rounded-xl border border-[var(--card-border)] bg-black/20 p-3 transition-colors hover:bg-black/30"
                          >
                            {/* Layout-Cropped Asset Thumbnail Media Blocks */}
                            <div className="relative flex h-14 w-14 shrink-0 select-none items-center justify-center overflow-hidden rounded-lg border border-white/5 bg-black/40 shadow-inner">
                              {isImg && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={record.url}
                                  alt=""
                                  className="h-full w-full object-cover"
                                  loading="lazy"
                                />
                              )}
                              {isVid && (
                                <video
                                  src={record.url}
                                  className="h-full w-full object-cover"
                                  muted
                                  playsInline
                                  preload="metadata"
                                />
                              )}
                              {isAud && (
                                <Music className="h-5 w-5 text-neutral-400" />
                              )}
                              {!isImg && !isVid && !isAud && (
                                <FileText className="h-5 w-5 text-neutral-400" />
                              )}
                            </div>

                            {/* Item Description Text Content Block */}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div
                                className="truncate font-mono text-[10px] font-medium text-[var(--text-secondary)]"
                                title={record.name}
                              >
                                {record.name}
                              </div>
                              <input
                                type="text"
                                readOnly
                                value={record.url}
                                className="w-full select-all rounded border border-white/5 bg-black/30 px-2 py-1 font-mono text-[11px] text-[var(--text-primary)] focus:outline-none"
                              />
                            </div>

                            {/* Actions Group Row */}
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(record.url);
                                  setCopiedIndex(idx);
                                  setTimeout(() => setCopiedIndex(null), 2000);
                                }}
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--card-border)] bg-black/10 p-2 text-[var(--text-secondary)] transition-all hover:bg-black/20 hover:text-[var(--text-primary)]"
                                title="Copy asset reference link"
                              >
                                {copiedIndex === idx ? (
                                  <Check className="h-4 w-4 text-green-400" />
                                ) : (
                                  <Copy className="h-4 w-4" />
                                )}
                              </button>
                              <button
                                onClick={() => handleDeleteHistoryItem(idx)}
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-500/10 bg-red-500/5 p-2 text-red-400 transition-all hover:bg-red-500/10"
                                title="Remove from tracking views"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </motion.div>
            </div>
          )}

          {/* TAB 4: MODERATION BLOCKLISTS */}
          {activeTab === "moderation" && (
            <div className="space-y-6">
              <h2 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                <Shield className="h-4 w-4" /> Content Moderation Control
              </h2>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="space-y-6 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-6 shadow-[var(--card-shadow)]"
              >
                <form onSubmit={handleSaveModeration} className="space-y-6">
                  <div className="grid gap-6 sm:grid-cols-2">
                    {/* Blocked Usernames */}
                    <div className="flex flex-col space-y-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Blocked Usernames / Reserved Terms
                      </label>
                      <p className="text-[10px] text-[var(--text-secondary)]">
                        Usernames that visitors cannot register, or use as guest
                        names. Type a term and press Enter or comma.
                      </p>
                      <div className="align-content-start flex min-h-[160px] flex-wrap gap-1.5 rounded-xl border border-[var(--card-border)] bg-black/10 p-2.5 transition-colors focus-within:border-[var(--accent)]">
                        {blockedUsernames.map((username) => (
                          <div
                            key={username}
                            className="flex items-center gap-1 rounded-md border border-[var(--card-border)] bg-black/20 px-2 py-0.5 text-xs text-[var(--text-primary)]"
                          >
                            <span>{username}</span>
                            <button
                              type="button"
                              aria-label={`Remove blocked username ${username}`}
                              onClick={() => {
                                setBlockedUsernames(
                                  blockedUsernames.filter((u) => u !== username)
                                );
                              }}
                              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-[var(--text-secondary)] transition-colors hover:text-red-400 active:text-red-300"
                            >
                              <X aria-hidden="true" className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        <input
                          type="text"
                          value={blockedUsernameInput}
                          onChange={(e) =>
                            setBlockedUsernameInput(e.target.value)
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === ",") {
                              e.preventDefault();
                              const trimmed = blockedUsernameInput
                                .trim()
                                .toLowerCase();
                              if (
                                trimmed &&
                                !blockedUsernames.includes(trimmed)
                              ) {
                                setBlockedUsernames([
                                  ...blockedUsernames,
                                  trimmed,
                                ]);
                              }
                              setBlockedUsernameInput("");
                            } else if (
                              e.key === "Backspace" &&
                              !blockedUsernameInput &&
                              blockedUsernames.length > 0
                            ) {
                              setBlockedUsernames(
                                blockedUsernames.slice(0, -1)
                              );
                            }
                          }}
                          className="min-w-[100px] flex-1 border-none bg-transparent py-0.5 text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
                          placeholder={
                            blockedUsernames.length === 0
                              ? "Type username and press Enter..."
                              : ""
                          }
                        />
                      </div>
                    </div>

                    {/* Blocked Words */}
                    <div className="flex flex-col space-y-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Blocked Words / Prohibited Content
                      </label>
                      <p className="text-[10px] text-[var(--text-secondary)]">
                        Submissions (guestbook entries, replies, comments)
                        containing these words will be blocked. Type a term and
                        press Enter or comma.
                      </p>
                      <div className="align-content-start flex min-h-[160px] flex-wrap gap-1.5 rounded-xl border border-[var(--card-border)] bg-black/10 p-2.5 transition-colors focus-within:border-[var(--accent)]">
                        {blockedWords.map((word) => (
                          <div
                            key={word}
                            className="flex items-center gap-1 rounded-md border border-[var(--card-border)] bg-black/20 px-2 py-0.5 text-xs text-[var(--text-primary)]"
                          >
                            <span>{word}</span>
                            <button
                              type="button"
                              aria-label={`Remove blocked word ${word}`}
                              onClick={() => {
                                setBlockedWords(
                                  blockedWords.filter((w) => w !== word)
                                );
                              }}
                              className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center text-[var(--text-secondary)] transition-colors hover:text-red-400 active:text-red-300"
                            >
                              <X aria-hidden="true" className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                        <input
                          type="text"
                          value={blockedWordInput}
                          onChange={(e) => setBlockedWordInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === ",") {
                              e.preventDefault();
                              const trimmed = blockedWordInput
                                .trim()
                                .toLowerCase();
                              if (trimmed && !blockedWords.includes(trimmed)) {
                                setBlockedWords([...blockedWords, trimmed]);
                              }
                              setBlockedWordInput("");
                            } else if (
                              e.key === "Backspace" &&
                              !blockedWordInput &&
                              blockedWords.length > 0
                            ) {
                              setBlockedWords(blockedWords.slice(0, -1));
                            }
                          }}
                          className="min-w-[100px] flex-1 border-none bg-transparent py-0.5 text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
                          placeholder={
                            blockedWords.length === 0
                              ? "Type word and press Enter..."
                              : ""
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {moderationError && (
                    <p className="text-xs font-semibold text-red-400">
                      {moderationError}
                    </p>
                  )}
                  {moderationSuccess && (
                    <p className="text-xs font-semibold text-green-400">
                      {moderationSuccess}
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={moderationSaving}
                      className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[var(--accent-text)] transition-colors hover:opacity-90 disabled:opacity-50"
                    >
                      {moderationSaving
                        ? "Saving blocklists..."
                        : "Save Blocklists"}
                    </button>
                  </div>
                </form>
              </motion.div>

              <section className="space-y-4 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)] sm:p-5">
                <div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Guestbook and blog comments
                  </h3>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Remove individual submissions from public pages.
                  </p>
                </div>
                {communityError && (
                  <p role="alert" className="text-sm text-red-400">{communityError}</p>
                )}
                {communityLoading ? (
                  <p role="status" className="text-sm text-[var(--text-secondary)]">
                    Loading recent submissions...
                  </p>
                ) : (
                  <div className="grid min-w-0 gap-6 xl:grid-cols-2">
                    <div className="min-w-0 space-y-3">
                      <h4 className="text-xs font-bold text-[var(--text-secondary)]">
                        Guestbook entries
                      </h4>
                      {communityEntries.length === 0 ? (
                        <p className="text-sm text-[var(--text-secondary)]">
                          No guestbook entries to moderate.
                        </p>
                      ) : communityEntries.map((entry) => (
                        <article
                          key={entry.id}
                          className="min-w-0 space-y-2 rounded-xl border border-[var(--card-border)] p-3"
                        >
                          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                            <strong className="break-all text-sm text-[var(--text-primary)]">
                              {entry.name}
                            </strong>
                            {matchesAdminUsername(entry.name, adminUser) && <AdminBadge />}
                            <span className="break-all font-mono text-xs text-[var(--text-secondary)]">
                              IP: {entry.authorIp || "not recorded"}
                            </span>
                            <time className="text-xs text-[var(--text-secondary)]">
                              {new Date(entry.timestamp).toLocaleString()}
                            </time>
                          </div>
                          <p className="break-words text-sm text-[var(--text-secondary)]">
                            {entry.message}
                          </p>
                          <button
                            type="button"
                            onClick={() => handleDeleteCommunityContent("guestbook", entry.id)}
                            className="min-h-11 cursor-pointer rounded-lg border border-red-500/30 px-3 text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/10 active:bg-red-500/20"
                          >
                            Delete entry
                          </button>
                        </article>
                      ))}
                    </div>
                    <div className="min-w-0 space-y-3">
                      <h4 className="text-xs font-bold text-[var(--text-secondary)]">
                        Blog comments
                      </h4>
                      {communityComments.length === 0 ? (
                        <p className="text-sm text-[var(--text-secondary)]">
                          No blog comments to moderate.
                        </p>
                      ) : communityComments.map((comment) => (
                        <article
                          key={`${comment.slug}:${comment.id}`}
                          className="min-w-0 space-y-2 rounded-xl border border-[var(--card-border)] p-3"
                        >
                          <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-2">
                            <strong className="break-all text-sm text-[var(--text-primary)]">
                              {comment.username}
                            </strong>
                            {matchesAdminUsername(comment.username, adminUser) && <AdminBadge />}
                            <span className="break-all font-mono text-xs text-[var(--text-secondary)]">
                              IP: {comment.authorIp || "not recorded"}
                            </span>
                            <time className="text-xs text-[var(--text-secondary)]">
                              {new Date(comment.createdAt).toLocaleString()}
                            </time>
                          </div>
                          <p className="break-words text-xs text-[var(--text-secondary)]">
                            {comment.title}
                          </p>
                          <p className="break-words text-sm text-[var(--text-secondary)]">
                            {comment.content}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              handleDeleteCommunityContent("comment", comment.id, comment.slug)
                            }
                            className="min-h-11 cursor-pointer rounded-lg border border-red-500/30 px-3 text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/10 active:bg-red-500/20"
                          >
                            Delete comment
                          </button>
                        </article>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <section className="space-y-5 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-4 shadow-[var(--card-shadow)] sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    Visitor IP security
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                    VPN, proxy, Tor, and relay results are for review only. They never ban visitors automatically.
                    Visit IPs and paths older than 30 days are pruned when a visit is logged or these records are opened.
                  </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fetchIpSecurity()}
                    disabled={securityLoading}
                    className="min-h-11 cursor-pointer rounded-lg border border-[var(--card-border)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-white/5 active:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {securityLoading ? "Refreshing..." : "Refresh records"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handlePruneExpiredVisits()}
                    disabled={visitPruning}
                    className="min-h-11 cursor-pointer rounded-lg border border-red-500/30 px-3 text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/10 active:bg-red-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {visitPruning ? "Deleting expired logs..." : "Prune expired visit logs"}
                  </button>
                </div>
                {visitPruneStatus && (
                  <p role="status" aria-live="polite" aria-atomic="true" className="text-sm text-[var(--text-secondary)]">
                    {visitPruneStatus}
                  </p>
                )}
                {securityError && (
                  <p role="alert" className="text-sm text-red-400">{securityError}</p>
                )}

                <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,0.75fr)]">
                  <div className="min-w-0 space-y-4">
                    <form onSubmit={handleAddIpBan} className="grid gap-3 sm:grid-cols-2">
                      <div className="min-w-0">
                        <label
                          htmlFor="ban-ip"
                          className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          IP address
                        </label>
                        <input
                          id="ban-ip"
                          value={banIpInput}
                          onChange={(event) => setBanIpInput(event.target.value)}
                          autoComplete="off"
                          spellCheck={false}
                          className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--card-border)] bg-black/10 px-3 text-sm text-[var(--text-primary)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                          placeholder="IPv4 or IPv6"
                          required
                        />
                      </div>
                      <div className="min-w-0">
                        <label
                          htmlFor="ban-reason"
                          className="mb-1 block text-xs font-semibold text-[var(--text-secondary)]"
                        >
                          Reason (optional)
                        </label>
                        <input
                          id="ban-reason"
                          value={banReasonInput}
                          onChange={(event) => setBanReasonInput(event.target.value)}
                          maxLength={200}
                          className="min-h-11 w-full min-w-0 rounded-lg border border-[var(--card-border)] bg-black/10 px-3 text-sm text-[var(--text-primary)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                          placeholder="Reason for the ban"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={banSaving}
                        className="min-h-11 cursor-pointer rounded-lg bg-[var(--accent)] px-4 text-sm font-bold text-[var(--accent-text)] transition-opacity hover:opacity-90 active:opacity-80 disabled:cursor-not-allowed disabled:opacity-50 sm:col-span-2"
                      >
                        {banSaving ? "Saving ban..." : "Ban this IP site-wide"}
                      </button>
                    </form>
                    <div>
                      <h4 className="mb-2 text-xs font-bold text-[var(--text-secondary)]">
                        Active exact-IP bans
                      </h4>
                      {securityLoading ? (
                        <p role="status" className="text-sm text-[var(--text-secondary)]">
                          Loading active bans...
                        </p>
                      ) : ipBans.length === 0 && !securityError ? (
                        <p className="text-sm text-[var(--text-secondary)]">
                          No active IP bans.
                        </p>
                      ) : ipBans.length > 0 ? (
                        <ul className="space-y-2">
                          {ipBans.map((ban) => (
                            <li
                              key={ban.ip}
                              className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--card-border)] p-3"
                            >
                              <div className="min-w-0">
                                <p className="break-all font-mono text-sm text-[var(--text-primary)]">
                                  {ban.ip}
                                </p>
                                <p className="break-words text-xs text-[var(--text-secondary)]">
                                  {ban.reason || "No reason recorded"} · {ban.createdBy}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveIpBan(ban.ip)}
                                className="min-h-11 cursor-pointer rounded-lg border border-[var(--card-border)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-white/5 active:bg-white/10"
                              >
                                Unban
                              </button>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {ipBanPage.totalPages > 1 && (
                        <nav
                          aria-label="IP ban pages"
                          className="mt-3 flex flex-wrap items-center justify-between gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => void fetchIpSecurity(ipBanPage.page - 1)}
                            disabled={securityLoading || ipBanPage.page <= 1}
                            className="min-h-11 cursor-pointer rounded-lg border border-[var(--card-border)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-white/5 active:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Previous
                          </button>
                          <span aria-live="polite" className="text-xs text-[var(--text-secondary)]">
                            Page {ipBanPage.page} of {ipBanPage.totalPages} · {ipBanPage.total} bans
                          </span>
                          <button
                            type="button"
                            onClick={() => void fetchIpSecurity(ipBanPage.page + 1)}
                            disabled={securityLoading || ipBanPage.page >= ipBanPage.totalPages}
                            className="min-h-11 cursor-pointer rounded-lg border border-[var(--card-border)] px-3 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-white/5 active:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            Next
                          </button>
                        </nav>
                      )}
                    </div>
                  </div>

                  <div className="min-w-0">
                    <h4 className="mb-2 text-xs font-bold text-[var(--text-secondary)]">
                      Recent page visits
                    </h4>
                    {securityLoading ? (
                      <p role="status" className="text-sm text-[var(--text-secondary)]">
                        Loading visitor records...
                      </p>
                    ) : ipVisits.length === 0 ? (
                      <p className="text-sm text-[var(--text-secondary)]">
                        No visits recorded yet. Records appear after a page is opened.
                      </p>
                    ) : (
                      <ul
                        aria-label="Visitor IP records"
                        tabIndex={0}
                        className="max-h-[min(34rem,60vh)] min-w-0 space-y-2 overflow-y-auto overscroll-contain rounded-xl border border-[var(--card-border)] p-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      >
                        {ipVisits.map((visit) => {
                          const flagged = visit.security
                            ? Object.entries(visit.security)
                                .filter(([, detected]) => detected)
                                .map(([name]) => name.replaceAll("_", " "))
                            : [];
                          const location = [
                            visit.location?.city,
                            visit.location?.region,
                            visit.location?.country,
                          ].filter(Boolean).join(", ");
                          const network =
                            visit.network?.name || visit.network?.autonomous_system_organization;
                          return (
                            <li
                              key={visit.id}
                              className="min-w-0 space-y-1 rounded-xl border border-[var(--card-border)] p-3"
                            >
                              <div className="flex min-w-0 flex-wrap justify-between gap-x-3 gap-y-1">
                                <span className="break-all font-mono text-xs text-[var(--text-primary)]">
                                  {visit.ip}
                                </span>
                                <time className="text-xs text-[var(--text-secondary)]">
                                  {new Date(visit.visitedAt).toLocaleString()}
                                </time>
                              </div>
                              <p className="break-all text-xs text-[var(--text-secondary)]">
                                {visit.paths.join(" ; ")}
                              </p>
                              {visit.userAgent && (
                                <p className="break-all text-xs text-[var(--text-secondary)]">
                                  User agent: {visit.userAgent}
                                </p>
                              )}
                              <p className="break-words text-xs text-[var(--text-secondary)]">
                                {visit.lookupStatus === "checked"
                                  ? flagged.length
                                    ? `Detected: ${flagged.join(", ")}`
                                    : "No VPN, proxy, Tor, or relay flags"
                                  : visit.lookupStatus === "not_configured"
                                    ? "VPNAPI key is not configured"
                                    : "VPNAPI lookup unavailable"}
                                {location ? ` · ${location}` : ""}
                                  {network ? ` · ${network}` : ""}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* TAB 5: PHOTOS GALLERY */}
          {activeTab === "photos" && (
            <div className="space-y-6">
              {!isCreatingPhoto && !editingPhoto ? (
                <>
                  <section
                    className="space-y-4 border-b border-[var(--card-border)] pb-6"
                    aria-labelledby="admin-albums-heading"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <h2
                        id="admin-albums-heading"
                        className="text-sm font-medium text-[var(--text-primary)]"
                      >
                        Albums
                      </h2>
                      <span className="text-xs text-[var(--text-secondary)]">
                        {albums.length} {albums.length === 1 ? "album" : "albums"}
                      </span>
                    </div>
                    <form
                      onSubmit={handleCreateAlbum}
                      className="flex flex-col gap-2 sm:flex-row"
                    >
                      <label className="sr-only" htmlFor="new-photo-album">
                        New album name
                      </label>
                      <input
                        id="new-photo-album"
                        value={albumNameInput}
                        onChange={(event) => setAlbumNameInput(event.target.value)}
                        maxLength={80}
                        placeholder="New album name"
                        className="min-h-11 min-w-0 flex-1 border-b border-[var(--card-border)] bg-transparent px-1 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={albumSaving || !albumNameInput.trim()}
                        className="min-h-11 px-3 text-sm text-[var(--text-primary)] underline underline-offset-4 disabled:opacity-50"
                      >
                        {albumSaving ? "Saving…" : "Create album"}
                      </button>
                    </form>
                    {albums.length > 0 && (
                      <ul className="divide-y divide-[var(--card-border)]">
                        {albums.map((album) => {
                          const albumPhotos = photos.filter(
                            (photo) => photo.album === album.name
                          );
                          return (
                            <li
                              key={album.slug}
                              className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center"
                            >
                              <form
                                onSubmit={(event) => handleRenameAlbum(event, album)}
                                className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center"
                              >
                                <label className="sr-only" htmlFor={`album-name-${album.slug}`}>
                                  Album name
                                </label>
                                <input
                                  id={`album-name-${album.slug}`}
                                  value={albumNameDrafts[album.slug] ?? album.name}
                                  onChange={(event) =>
                                    setAlbumNameDrafts((drafts) => ({
                                      ...drafts,
                                      [album.slug]: event.target.value,
                                    }))
                                  }
                                  maxLength={80}
                                  className="min-h-11 min-w-0 max-w-56 border-b border-transparent bg-transparent text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                                />
                                <p className="text-xs text-[var(--text-secondary)]">
                                  {albumPhotos.length} {albumPhotos.length === 1 ? "photo" : "photos"}
                                </p>
                                {albumNameDrafts[album.slug]?.trim() !== album.name && (
                                  <button
                                    type="submit"
                                    className="min-h-11 px-2 text-xs text-[var(--text-secondary)] underline underline-offset-4"
                                  >
                                    Save name
                                  </button>
                                )}
                              </form>
                              <label className="flex min-w-0 items-center gap-2 text-xs text-[var(--text-secondary)]">
                                <span className="shrink-0">Cover</span>
                                <select
                                  value={album.coverPhotoId || ""}
                                  onChange={(event) =>
                                    handleSetAlbumCover(album, event.target.value)
                                  }
                                  disabled={albumPhotos.length === 0}
                                  className="min-h-11 min-w-0 max-w-64 border-b border-[var(--card-border)] bg-[var(--bg-primary)] px-1 text-[var(--text-primary)]"
                                >
                                  <option value="">First photo</option>
                                  {albumPhotos.map((photo) => (
                                    <option key={photo.id} value={photo.id}>
                                      {photo.description || photo.id}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <Link
                                href={`/photos/${encodeURIComponent(album.slug)}`}
                                target="_blank"
                                className="min-h-11 self-start py-3 text-xs text-[var(--text-secondary)] underline underline-offset-4 sm:self-auto"
                              >
                                View
                              </Link>
                              <button
                                type="button"
                                onClick={() => handleDeleteAlbum(album)}
                                className="min-h-11 self-start py-3 text-xs text-red-400 underline underline-offset-4 sm:self-auto"
                              >
                                Delete
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    {albumError && (
                      <p role="alert" className="text-xs text-red-400">
                        {albumError}
                      </p>
                    )}
                  </section>
                  <div className="flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      <FolderOpen className="h-4 w-4" /> Gallery Photo Items ({photos.length})
                    </h2>
                    <button
                      onClick={handleOpenCreatePhoto}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent-text)] transition-opacity hover:opacity-90"
                    >
                      <PlusCircle className="h-3.5 w-3.5" /> Add Photo
                    </button>
                  </div>

                  {photosLoading ? (
                    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div
                          key={i}
                          className="flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-3 animate-pulse space-y-3"
                        >
                          <div className="aspect-video w-full rounded-lg bg-white/5" />
                          <div className="space-y-1.5 flex-1">
                            <div className="h-3 w-5/6 rounded bg-white/5" />
                            <div className="h-2.5 w-1/3 rounded bg-white/5" />
                          </div>
                          <div className="h-7 w-full rounded bg-white/5" />
                        </div>
                      ))}
                    </div>
                  ) : photos.length === 0 ? (
                    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-12 text-center text-sm text-[var(--text-secondary)] italic">
                      No photos added to your gallery yet. Click "Add Photo" to get started!
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
                      {photos.map((photo) => (
                        <div
                          key={photo.id}
                          className="group relative flex flex-col justify-between overflow-hidden rounded-xl border border-[var(--card-border)] bg-[var(--card-bg)] p-3 shadow-sm transition-all hover:bg-[var(--card-bg-mix)]"
                        >
                          <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-[var(--card-border)] bg-black/5">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={photo.url}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                            {photo.aspectRatio && (
                              <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 py-0.5 font-mono text-[9px] text-white">
                                {photo.aspectRatio} Aspect
                              </span>
                            )}
                          </div>
                          
                          <div className="mt-3 flex-1 space-y-1.5">
                            <p className="line-clamp-2 text-xs text-[var(--text-primary)] font-medium">
                              {photo.description || <span className="italic text-[var(--text-secondary)]">No description</span>}
                            </p>
                            {photo.tags && photo.tags.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {photo.tags.map((tag) => (
                                  <span key={tag} className="rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 text-[9px] text-[var(--text-secondary)]">
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="mt-3 flex items-center justify-end gap-1.5 border-t border-[var(--card-border)] pt-2.5">
                            <button
                              onClick={() => handleOpenEditPhoto(photo)}
                              className="flex h-7 w-7 items-center justify-center rounded border border-[var(--card-border)] bg-black/5 p-1.5 text-[var(--text-secondary)] transition-all hover:bg-black/10 hover:text-[var(--text-primary)]"
                              title="Edit photo info"
                            >
                              <Edit className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeletePhoto(photo.id)}
                              className="flex h-7 w-7 items-center justify-center rounded border border-red-500/10 bg-red-500/5 p-1.5 text-red-400 transition-all hover:bg-red-500/10"
                              title="Delete photo"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-6 shadow-[var(--card-shadow)]"
                >
                  <form onSubmit={handleSavePhoto} className="space-y-4">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      {isCreatingPhoto ? "Add New Photo" : "Edit Photo"}
                    </h3>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Image Source URL
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={photoUrl}
                          onChange={(e) => setPhotoUrl(e.target.value)}
                          onBlur={() => autoDetectAspectRatio(photoUrl)}
                          className="w-full flex-1 rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                          placeholder="https://... or upload in Cloud Uploader first"
                        />
                        <button
                          type="button"
                          onClick={() => autoDetectAspectRatio(photoUrl)}
                          className="rounded-xl border border-[var(--card-border)] bg-black/5 px-3 text-xs text-[var(--text-secondary)] hover:bg-black/10"
                          title="Detect image dimensions"
                        >
                          Detect Ratio
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Aspect Ratio (Width / Height)
                        </label>
                        <input
                          type="text"
                          required
                          value={photoAspectRatio}
                          onChange={(e) => setPhotoAspectRatio(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm font-mono"
                          placeholder="e.g. 1.5, 0.75, 1.0"
                        />
                        <span className="text-[9px] text-[var(--text-secondary)] block">
                          Tip: Portrait has ratio &lt; 1, Landscape &gt; 1, Square = 1. Auto-calculates on URL blur.
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Tags (comma-separated)
                        </label>
                        <input
                          type="text"
                          value={photoTags}
                          onChange={(e) => setPhotoTags(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                          placeholder="e.g. landscape, travel, digital"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Description / Caption
                      </label>
                      <textarea
                        rows={3}
                        value={photoDesc}
                        onChange={(e) => setPhotoDesc(e.target.value)}
                        className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                        placeholder="Caption shown on hover or full screen overlay..."
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label htmlFor="photo-album" className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Album
                        </label>
                        <input
                          id="photo-album"
                          type="text"
                          value={photoAlbum}
                          onChange={(e) => setPhotoAlbum(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                          placeholder="Optional album name"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="photo-music-start" className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Music start (ms)
                        </label>
                        <input
                          id="photo-music-start"
                          type="number"
                          min="0"
                          value={photoMusicStart}
                          onChange={(e) => setPhotoMusicStart(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                        />
                      </div>
                    </div>

                    <section
                      className="space-y-3 border-y border-[var(--card-border)] py-4"
                      aria-labelledby="photo-music-search-heading"
                    >
                      <h4
                        id="photo-music-search-heading"
                        className="text-sm font-medium text-[var(--text-primary)]"
                      >
                        Find a track
                      </h4>
                      <form
                        onSubmit={handleSearchPhotoMusic}
                        className="flex flex-col gap-2 sm:flex-row"
                      >
                        <label className="sr-only" htmlFor="photo-music-search">
                          Search YouTube Music
                        </label>
                        <input
                          id="photo-music-search"
                          value={photoMusicQuery}
                          onChange={(event) => setPhotoMusicQuery(event.target.value)}
                          maxLength={120}
                          placeholder="Track or artist"
                          className="min-h-11 min-w-0 flex-1 border-b border-[var(--card-border)] bg-transparent px-1 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={photoMusicSearching || !photoMusicQuery.trim()}
                          className="min-h-11 px-3 text-sm text-[var(--text-primary)] underline underline-offset-4 disabled:opacity-50"
                        >
                          {photoMusicSearching ? "Searching…" : "Search"}
                        </button>
                      </form>
                      {photoMusicSearchError && (
                        <p role="status" className="text-xs text-[var(--text-secondary)]">
                          {photoMusicSearchError}
                        </p>
                      )}
                      {photoMusicResults.length > 0 && (
                        <ul className="divide-y divide-[var(--card-border)]">
                          {photoMusicResults.map((track) => (
                            <li
                              key={track.videoId}
                              className="flex items-center gap-3 py-2"
                            >
                              <img
                                src={track.thumbnail}
                                alt=""
                                width={48}
                                height={48}
                                className="h-12 w-12 shrink-0 object-cover"
                              />
                              <button
                                type="button"
                                onClick={() => handleSelectPhotoMusic(track)}
                                className="min-h-11 min-w-0 flex-1 text-left"
                                aria-label={`Select ${track.title} by ${track.artist}`}
                              >
                                <span className="block truncate text-sm text-[var(--text-primary)]">
                                  {track.title}
                                </span>
                                <span className="block truncate text-xs text-[var(--text-secondary)]">
                                  {track.artist} · {track.duration}
                                </span>
                              </button>
                              <a
                                href={`https://music.youtube.com/watch?v=${encodeURIComponent(track.videoId)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="min-h-11 shrink-0 py-3 text-xs text-[var(--text-secondary)] underline underline-offset-4"
                              >
                                Open
                              </a>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label htmlFor="photo-music-title" className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Music title
                        </label>
                        <input
                          id="photo-music-title"
                          type="text"
                          value={photoMusicTitle}
                          onChange={(e) => setPhotoMusicTitle(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                          placeholder="Track title"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="photo-music-artist" className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Music artist
                        </label>
                        <input
                          id="photo-music-artist"
                          type="text"
                          value={photoMusicArtist}
                          onChange={(e) => setPhotoMusicArtist(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                          placeholder="Artist name"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label htmlFor="photo-music-artwork" className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Music artwork URL
                        </label>
                        <input
                          id="photo-music-artwork"
                          type="url"
                          value={photoMusicArtwork}
                          onChange={(e) => setPhotoMusicArtwork(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                          placeholder="https://..."
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="photo-music-url" className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Music source URL
                        </label>
                        <input
                          id="photo-music-url"
                          type="url"
                          value={photoMusicUrl}
                          onChange={(e) => setPhotoMusicUrl(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                          placeholder="YouTube Music or Spotify URL"
                        />
                      </div>
                    </div>

                    {photoError && (
                      <p className="text-xs font-semibold text-red-400">
                        {photoError}
                      </p>
                    )}
                    {photoSuccess && (
                      <p className="text-xs font-semibold text-green-400">
                        {photoSuccess}
                      </p>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handleClosePhotoEditor}
                        className="rounded-xl border border-[var(--card-border)] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] hover:bg-black/5"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={photoSaving}
                        className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[var(--accent-text)] transition-colors hover:opacity-90 disabled:opacity-50"
                      >
                        {photoSaving ? "Saving..." : "Save Photo"}
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </div>
          )}

          {/* TAB 6: WEB BADGES */}
          {activeTab === "badges" && (
            <div className="space-y-6">
              {!isCreatingBadge && !editingBadge ? (
                <>
                  <div className="flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                      <Layers className="h-4 w-4" /> Web Badges ({badges.length})
                    </h2>
                    <button
                      onClick={handleOpenCreateBadge}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--accent-text)] transition-opacity hover:opacity-90"
                    >
                      <PlusCircle className="h-3.5 w-3.5" /> Add Badge
                    </button>
                  </div>

                  {badgeError && (
                    <p className="text-xs font-semibold text-red-400">
                      {badgeError}
                    </p>
                  )}
                  {badgeSuccess && (
                    <p className="text-xs font-semibold text-green-400">
                      {badgeSuccess}
                    </p>
                  )}

                  {badgesLoading ? (
                    <div className="space-y-3 rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-6">
                      <div className="h-4 w-1/4 rounded bg-white/5 animate-pulse" />
                      <div className="h-20 w-full rounded bg-white/5 animate-pulse" />
                    </div>
                  ) : badges.length === 0 ? (
                    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-12 text-center text-sm text-[var(--text-secondary)] italic">
                      No web badges added yet. Click "Add Badge" to get started!
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[var(--card-border)] bg-black/20 text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                            <th className="p-4 w-12 text-center">Order</th>
                            <th className="p-4 w-28 text-center">Preview</th>
                            <th className="p-4">Title / Alt</th>
                            <th className="p-4">Target Link</th>
                            <th className="p-4 w-24 text-center">Size</th>
                            <th className="p-4 w-32 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--card-border)]">
                          {badges.map((badge, idx) => (
                            <tr
                              key={badge.id}
                              className="text-xs hover:bg-[var(--card-bg-mix)] transition-colors"
                            >
                              <td className="p-4 text-center font-mono text-neutral-400">
                                {idx + 1}
                              </td>
                              <td className="p-4 align-middle">
                                <div className="flex items-center justify-center bg-black/20 rounded p-2 border border-white/5 w-24 h-12 mx-auto">
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={badge.imageUrl}
                                    alt={badge.title}
                                    style={{
                                      width: badge.size === "80x15" ? "80px" : "88px",
                                      height: badge.size === "80x15" ? "15px" : "31px",
                                      objectFit: "contain",
                                      imageRendering: "pixelated",
                                    }}
                                    className="max-w-full max-h-full"
                                  />
                                </div>
                              </td>
                              <td className="p-4 font-semibold text-[var(--text-primary)] max-w-[150px] truncate">
                                {badge.title || <span className="italic text-neutral-500 font-normal">None</span>}
                              </td>
                              <td className="p-4 font-mono text-neutral-400 max-w-[200px] truncate">
                                {badge.linkUrl ? (
                                  <a
                                    href={badge.linkUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="hover:text-[var(--accent)] underline"
                                  >
                                    {badge.linkUrl}
                                  </a>
                                ) : (
                                  <span className="italic text-neutral-500 font-normal">None</span>
                                )}
                              </td>
                              <td className="p-4 text-center font-mono">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  badge.size === "80x15" ? "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20" : "bg-purple-500/10 text-purple-400 border border-purple-500/20"
                                }`}>
                                  {badge.size}
                                </span>
                              </td>
                              <td className="p-4 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    onClick={() => handleMoveBadge(idx, "up")}
                                    disabled={idx === 0}
                                    className="p-1 rounded border border-[var(--card-border)] bg-black/5 text-[var(--text-secondary)] hover:bg-black/10 disabled:opacity-30 disabled:pointer-events-none"
                                    title="Move Up"
                                  >
                                    <ChevronUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleMoveBadge(idx, "down")}
                                    disabled={idx === badges.length - 1}
                                    className="p-1 rounded border border-[var(--card-border)] bg-black/5 text-[var(--text-secondary)] hover:bg-black/10 disabled:opacity-30 disabled:pointer-events-none"
                                    title="Move Down"
                                  >
                                    <ChevronDown className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleOpenEditBadge(badge)}
                                    className="p-1 rounded border border-[var(--card-border)] bg-black/5 text-[var(--text-secondary)] hover:bg-black/10"
                                    title="Edit Badge"
                                  >
                                    <Edit className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteBadge(badge.id)}
                                    className="p-1 rounded border border-red-500/10 bg-red-500/5 text-red-400 hover:bg-red-500/10"
                                    title="Delete Badge"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-2xl border border-[var(--card-border)] bg-[var(--card-bg)] p-6 shadow-[var(--card-shadow)]"
                >
                  <form onSubmit={handleAddOrEditBadgeSubmit} className="space-y-4">
                    <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      {isCreatingBadge ? "Add New Web Badge" : "Edit Web Badge"}
                    </h3>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Badge Size
                        </label>
                        <select
                          value={badgeSize}
                          onChange={(e) => setBadgeSize(e.target.value as "88x31" | "80x15")}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/15 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm font-semibold"
                        >
                          <option value="88x31">Standard Button (88x31)</option>
                          <option value="80x15">Anti-Pixel Badge (80x15)</option>
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Badge Title / Alt Text
                        </label>
                        <input
                          type="text"
                          required
                          value={badgeTitle}
                          onChange={(e) => setBadgeTitle(e.target.value)}
                          className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                          placeholder="e.g. Made with Notepad"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Badge Image Source URL
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          value={badgeImageUrl}
                          onChange={(e) => setBadgeImageUrl(e.target.value)}
                          className="w-full flex-1 rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm font-mono text-[11px]"
                          placeholder="https://... or upload a local file"
                        />
                        <div className="relative">
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleBadgeImageUpload(file);
                            }}
                            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                            disabled={badgeUploadLoading}
                          />
                          <button
                            type="button"
                            disabled={badgeUploadLoading}
                            className="h-full rounded-xl border border-[var(--card-border)] bg-black/5 px-4 text-xs font-bold text-[var(--text-secondary)] hover:bg-black/10 disabled:opacity-50 flex items-center gap-1"
                          >
                            <Upload className="h-3.5 w-3.5" />
                            {badgeUploadLoading ? "Uploading..." : "Upload File"}
                          </button>
                        </div>
                      </div>
                      <span className="text-[9px] text-[var(--text-secondary)] block">
                        Direct links and files are supported. Uploaded files use R2 when it is available.
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                        Target Link URL (Optional)
                      </label>
                      <input
                        type="text"
                        value={badgeLinkUrl}
                        onChange={(e) => setBadgeLinkUrl(e.target.value)}
                        className="w-full rounded-xl border border-[var(--card-border)] bg-black/10 px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none sm:text-sm"
                        placeholder="e.g. https://notepad-plus-plus.org"
                      />
                    </div>

                    {badgeError && (
                      <p className="text-xs font-semibold text-red-400">
                        {badgeError}
                      </p>
                    )}
                    {badgeSuccess && (
                      <p className="text-xs font-semibold text-green-400">
                        {badgeSuccess}
                      </p>
                    )}

                    {badgeImageUrl && (
                      <div className="mt-4 p-4 border border-[var(--card-border)] bg-black/20 rounded-xl flex flex-col items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                          Badge Live Preview
                        </span>
                        <div className="flex items-center justify-center p-4 bg-black/45 rounded-lg border border-white/5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={badgeImageUrl}
                            alt="Preview"
                            style={{
                              width: badgeSize === "80x15" ? "80px" : "88px",
                              height: badgeSize === "80x15" ? "15px" : "31px",
                              objectFit: "contain",
                              imageRendering: "pixelated",
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                      <button
                        type="button"
                        onClick={handleCloseBadgeEditor}
                        className="rounded-xl border border-[var(--card-border)] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)] hover:bg-black/5"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={badgeSaving || badgeUploadLoading}
                        className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[var(--accent-text)] transition-colors hover:opacity-90 disabled:opacity-50"
                      >
                        {badgeSaving ? "Saving..." : "Save Badge"}
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </div>
          )}
        </div>

        <div className="mx-auto mt-12 max-w-4xl px-4 sm:px-6 lg:px-8">
          <PageFooter />
        </div>
      </main>
    </>
  );
}
