const CACHE_KEY = "repo_index_github_cache_v1";
const CACHE_TTL_MS = 10 * 60 * 1000;
const THEME_KEY = "repo_index_theme";
const PAT_KEY = "repo_index_actions_pat";

const LANG_COLORS = {
  JavaScript: "#f1e05a",
  TypeScript: "#3178c6",
  Python: "#3572A5",
  "C#": "#178600",
  "C# / Python": "#6366f1",
  HTML: "#e34c26",
  CSS: "#563d7c",
  Shell: "#89e051",
  PowerShell: "#012456",
  Go: "#00ADD8",
  Rust: "#dea584"
};

const state = {
  username: "working20230510",
  repos: [],
  visibility: "all",
  pagesOnly: false,
  language: "all",
  sort: "featured",
  query: ""
};

const els = {
  siteTitle: document.getElementById("site-title"),
  siteSubtitle: document.getElementById("site-subtitle"),
  statTotal: document.getElementById("stat-total"),
  statPublic: document.getElementById("stat-public"),
  statPrivate: document.getElementById("stat-private"),
  statPages: document.getElementById("stat-pages"),
  syncStatus: document.getElementById("sync-status"),
  searchInput: document.getElementById("search-input"),
  languageSelect: document.getElementById("language-select"),
  sortSelect: document.getElementById("sort-select"),
  pagesOnlyBtn: document.getElementById("pages-only-btn"),
  repoGrid: document.getElementById("repo-grid"),
  emptyState: document.getElementById("empty-state"),
  resetFiltersBtn: document.getElementById("reset-filters-btn"),
  refreshBtn: document.getElementById("refresh-btn"),
  syncPrivateBtn: document.getElementById("sync-private-btn"),
  syncModal: document.getElementById("sync-modal"),
  syncModalClose: document.getElementById("sync-modal-close"),
  syncPatInput: document.getElementById("sync-pat-input"),
  syncModalStatus: document.getElementById("sync-modal-status"),
  syncTriggerBtn: document.getElementById("sync-trigger-btn"),
  syncClearPatBtn: document.getElementById("sync-clear-pat-btn"),
  themeToggle: document.getElementById("theme-toggle"),
  iconSun: document.getElementById("theme-icon-sun"),
  iconMoon: document.getElementById("theme-icon-moon")
};

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem(THEME_KEY, theme);
  if (theme === "dark") {
    els.iconSun.classList.remove("hidden");
    els.iconMoon.classList.add("hidden");
  } else {
    els.iconSun.classList.add("hidden");
    els.iconMoon.classList.remove("hidden");
  }
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatRelativeTime(isoDate) {
  if (!isoDate) return "本地清单";
  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (Number.isNaN(diffMs)) return "未知";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${Math.max(1, mins)} 分钟前`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} 小时前`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} 天前`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} 个月前`;
  return `${Math.floor(months / 12)} 年前`;
}

function resolvePagesUrl(repo, username) {
  if (repo.pages_url) return repo.pages_url;
  if (repo.homepage && /^https?:\/\//i.test(repo.homepage)) return repo.homepage;
  if (repo.has_pages) {
    if (repo.name.toLowerCase() === `${username.toLowerCase()}.github.io`) {
      return `https://${username}.github.io/`;
    }
    return `https://${username}.github.io/${repo.name}/`;
  }
  return "";
}

async function fetchConfig() {
  try {
    const res = await fetch(`repos.json?t=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    console.warn("无法读取 repos.json:", err);
    return { username: "working20230510", customRepos: [], overrides: {} };
  }
}

async function fetchPublicRepos(username, forceRefresh = false) {
  if (!forceRefresh) {
    try {
      const cachedRaw = localStorage.getItem(CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && cached.username === username && Date.now() - cached.ts < CACHE_TTL_MS) {
          return { data: cached.data, fromCache: true, ts: cached.ts };
        }
      }
    } catch (_) {
      // ignore cache parse errors
    }
  }

  const url = `https://api.github.com/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated`;
  const res = await fetch(url, {
    headers: { Accept: "application/vnd.github+json" }
  });

  if (!res.ok) {
    throw new Error(`GitHub API ${res.status}`);
  }

  const data = await res.json();
  const ts = Date.now();
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ username, ts, data }));
  } catch (_) {
    // ignore storage quota errors
  }
  return { data, fromCache: false, ts };
}

function mergeRepos(publicRepos, config) {
  const username = config.username || state.username;
  const overrides = config.overrides || {};
  const map = new Map();

  for (const r of publicRepos) {
    if (!r || !r.name) continue;
    // Skip the index repo itself if desired? Keep it or mark it; keeping it is transparent.
    const ov = overrides[r.name] || {};
    const merged = {
      name: r.name,
      description: ov.description || r.description || "暂无项目简介",
      html_url: r.html_url,
      homepage: r.homepage || "",
      has_pages: Boolean(r.has_pages),
      pages_url: ov.pages_url || resolvePagesUrl(r, username),
      language: ov.language || r.language || "其他",
      stargazers_count: r.stargazers_count || 0,
      forks_count: r.forks_count || 0,
      private: Boolean(r.private),
      fork: Boolean(r.fork),
      topics: Array.from(new Set([...(r.topics || []), ...(ov.topics || [])])),
      updated_at: r.updated_at || "",
      featured: Boolean(ov.featured)
    };
    map.set(r.name.toLowerCase(), merged);
  }

  for (const c of config.customRepos || []) {
    if (!c || !c.name) continue;
    const key = c.name.toLowerCase();
    if (map.has(key)) {
      const existing = map.get(key);
      map.set(key, {
        ...existing,
        description: c.description || existing.description,
        pages_url: c.pages_url || existing.pages_url,
        topics: Array.from(new Set([...(existing.topics || []), ...(c.topics || [])])),
        featured: c.featured ?? existing.featured
      });
    } else {
      map.set(key, {
        name: c.name,
        description: c.description || "暂无项目简介",
        html_url: c.html_url || `https://github.com/${username}/${c.name}`,
        homepage: c.homepage || "",
        has_pages: Boolean(c.has_pages || c.pages_url),
        pages_url: c.pages_url || "",
        language: c.language || "其他",
        stargazers_count: c.stargazers_count || 0,
        forks_count: c.forks_count || 0,
        private: c.private !== undefined ? Boolean(c.private) : true,
        fork: false,
        topics: c.topics || [],
        updated_at: c.updated_at || "",
        featured: Boolean(c.featured)
      });
    }
  }

  return Array.from(map.values());
}

function populateLanguageOptions(repos) {
  const langs = Array.from(new Set(repos.map((r) => r.language).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, "zh-CN")
  );
  const current = state.language;
  els.languageSelect.innerHTML = `<option value="all">所有语言 (${langs.length})</option>`;
  for (const lang of langs) {
    const opt = document.createElement("option");
    opt.value = lang;
    opt.textContent = lang;
    els.languageSelect.appendChild(opt);
  }
  if (langs.includes(current)) {
    els.languageSelect.value = current;
  } else {
    state.language = "all";
  }
}

function updateStats(repos) {
  const publicCount = repos.filter((r) => !r.private).length;
  const privateCount = repos.filter((r) => r.private).length;
  const pagesCount = repos.filter((r) => Boolean(r.pages_url)).length;

  els.statTotal.textContent = repos.length;
  els.statPublic.textContent = publicCount;
  els.statPrivate.textContent = privateCount;
  els.statPages.textContent = pagesCount;
}

function getFilteredRepos() {
  const q = state.query.trim().toLowerCase();
  const filtered = state.repos.filter((r) => {
    if (state.visibility === "public" && r.private) return false;
    if (state.visibility === "private" && !r.private) return false;
    if (state.pagesOnly && !r.pages_url) return false;
    if (state.language !== "all" && r.language !== state.language) return false;

    if (q) {
      const haystack = [r.name, r.description, r.language, ...(r.topics || [])]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (state.sort === "featured") {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      if (Boolean(a.pages_url) !== Boolean(b.pages_url)) return a.pages_url ? -1 : 1;
      return (b.updated_at || "").localeCompare(a.updated_at || "") || a.name.localeCompare(b.name);
    }
    if (state.sort === "updated") {
      return (b.updated_at || "").localeCompare(a.updated_at || "") || a.name.localeCompare(b.name);
    }
    if (state.sort === "stars") {
      return b.stargazers_count - a.stargazers_count || a.name.localeCompare(b.name);
    }
    return a.name.localeCompare(b.name);
  });

  return filtered;
}

function renderRepos() {
  const list = getFilteredRepos();

  if (list.length === 0) {
    els.repoGrid.innerHTML = "";
    els.emptyState.classList.remove("hidden");
    return;
  }

  els.emptyState.classList.add("hidden");
  els.repoGrid.innerHTML = list
    .map((repo) => {
      const langColor = LANG_COLORS[repo.language] || "#94a3b8";
      const visibilityBadge = repo.private
        ? `<span class="badge badge-private">私有</span>`
        : `<span class="badge badge-public">公开</span>`;
      const featuredBadge = repo.featured ? `<span class="badge badge-featured">精选</span>` : "";
      const topicsHtml = (repo.topics || [])
        .slice(0, 4)
        .map((t) => `<span class="topic-tag">${escapeHtml(t)}</span>`)
        .join("");

      const pagesBtn = repo.pages_url
        ? `<a class="btn btn-primary" href="${escapeHtml(repo.pages_url)}" target="_blank" rel="noopener noreferrer">打开网页 ↗</a>`
        : "";

      return `
        <article class="repo-card">
          <div>
            <div class="card-top">
              <div class="repo-title-wrap">
                <h2 class="repo-name">
                  <a href="${escapeHtml(repo.html_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(repo.name)}</a>
                </h2>
              </div>
              <div class="badges">
                ${featuredBadge}
                ${visibilityBadge}
              </div>
            </div>
            <p class="repo-desc" title="${escapeHtml(repo.description)}">${escapeHtml(repo.description)}</p>
            ${topicsHtml ? `<div class="topic-list">${topicsHtml}</div>` : ""}
          </div>

          <div>
            <div class="card-meta">
              <span class="meta-item">
                <span class="lang-dot" style="background:${langColor}"></span>
                ${escapeHtml(repo.language)}
              </span>
              ${
                repo.stargazers_count > 0
                  ? `<span class="meta-item">★ ${repo.stargazers_count}</span>`
                  : ""
              }
              <span class="meta-item">更新：${escapeHtml(formatRelativeTime(repo.updated_at))}</span>
            </div>

            <div class="card-actions">
              ${pagesBtn}
              <a class="btn btn-secondary" href="${escapeHtml(repo.html_url)}" target="_blank" rel="noopener noreferrer">
                GitHub 仓库
              </a>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

async function loadData(forceRefresh = false) {
  els.refreshBtn.classList.add("spinning");
  const config = await fetchConfig();
  state.username = config.username || "working20230510";

  if (config.title) {
    document.title = config.title;
    els.siteTitle.textContent = config.title.split("·")[0].trim() || state.username;
  }
  if (config.subtitle) {
    els.siteSubtitle.textContent = config.subtitle;
  }

  let publicRepos = [];
  let statusText = "";

  try {
    const result = await fetchPublicRepos(state.username, forceRefresh);
    publicRepos = result.data;
    const timeStr = new Date(result.ts).toLocaleTimeString("zh-CN", {
      hour: "2-digit",
      minute: "2-digit"
    });
    statusText = result.fromCache
      ? `已同步公开仓库（缓存于 ${timeStr}）`
      : `已从 GitHub 实时同步（${timeStr}）`;
  } catch (err) {
    console.warn("GitHub API 拉取失败，回退至本地清单:", err);
    statusText = `GitHub API 暂不可用，已展示 repos.json 清单`;
  }

  state.repos = mergeRepos(publicRepos, config);
  els.syncStatus.textContent = statusText;
  updateStats(state.repos);
  populateLanguageOptions(state.repos);
  renderRepos();
  els.refreshBtn.classList.remove("spinning");
}

function bindEvents() {
  els.searchInput.addEventListener("input", (e) => {
    state.query = e.target.value;
    renderRepos();
  });

  document.querySelectorAll(".filter-chip[data-visibility]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll(".filter-chip[data-visibility]")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.visibility = btn.dataset.visibility;
      renderRepos();
    });
  });

  els.pagesOnlyBtn.addEventListener("click", () => {
    state.pagesOnly = !state.pagesOnly;
    els.pagesOnlyBtn.classList.toggle("active", state.pagesOnly);
    renderRepos();
  });

  els.languageSelect.addEventListener("change", (e) => {
    state.language = e.target.value;
    renderRepos();
  });

  els.sortSelect.addEventListener("change", (e) => {
    state.sort = e.target.value;
    renderRepos();
  });

  els.resetFiltersBtn.addEventListener("click", () => {
    state.visibility = "all";
    state.pagesOnly = false;
    state.language = "all";
    state.query = "";
    els.searchInput.value = "";
    els.languageSelect.value = "all";
    els.pagesOnlyBtn.classList.remove("active");
    document
      .querySelectorAll(".filter-chip[data-visibility]")
      .forEach((b) => b.classList.toggle("active", b.dataset.visibility === "all"));
    renderRepos();
  });

  els.refreshBtn.addEventListener("click", () => loadData(true));

  els.syncPrivateBtn.addEventListener("click", () => {
    const savedPat = localStorage.getItem(PAT_KEY) || "";
    els.syncPatInput.value = savedPat;
    els.syncModalStatus.className = "modal-status hidden";
    els.syncModalStatus.textContent = "";
    els.syncModal.showModal();
  });

  els.syncModalClose.addEventListener("click", () => els.syncModal.close());
  els.syncModal.addEventListener("click", (e) => {
    if (e.target === els.syncModal) els.syncModal.close();
  });

  els.syncClearPatBtn.addEventListener("click", () => {
    localStorage.removeItem(PAT_KEY);
    els.syncPatInput.value = "";
    setSyncModalStatus("已清除当前浏览器中保存的 Token。", "ok");
  });

  els.syncTriggerBtn.addEventListener("click", triggerPrivateRepoSync);

  els.themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });
}

function setSyncModalStatus(msg, type = "") {
  els.syncModalStatus.textContent = msg;
  els.syncModalStatus.className = `modal-status ${type}`.trim();
}

async function triggerPrivateRepoSync() {
  const token = els.syncPatInput.value.trim();
  if (!token) {
    setSyncModalStatus("请先填入具有 repo / workflow 权限的 GitHub Token。", "err");
    return;
  }

  localStorage.setItem(PAT_KEY, token);
  const owner = state.username || "working20230510";
  const repo = `${owner}.github.io`;
  const headers = {
    Authorization: `token ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json"
  };

  els.syncTriggerBtn.disabled = true;
  els.syncTriggerBtn.textContent = "触发中...";
  setSyncModalStatus("正在触发 GitHub Actions 同步工作流...");

  try {
    const startedAt = Date.now();
    const dispRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/actions/workflows/sync-repos.yml/dispatches`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({ ref: "main" })
      }
    );

    if (!dispRes.ok) {
      throw new Error(`触发失败 (HTTP ${dispRes.status})，请检查 Token 权限是否包含 workflow`);
    }

    setSyncModalStatus("已触发工作流，正在等待 GitHub Actions 完成同步...");

    let completed = false;
    for (let i = 0; i < 20; i += 1) {
      await new Promise((r) => setTimeout(r, 3500));
      const runsRes = await fetch(
        `https://api.github.com/repos/${owner}/${repo}/actions/workflows/sync-repos.yml/runs?per_page=1`,
        { headers }
      );
      if (!runsRes.ok) continue;
      const runsJson = await runsRes.json();
      const latest = (runsJson.workflow_runs || [])[0];
      if (!latest) continue;

      const runCreated = new Date(latest.created_at).getTime();
      if (runCreated + 15000 < startedAt) continue;

      if (latest.status === "completed") {
        if (latest.conclusion === "success") {
          completed = true;
          break;
        }
        throw new Error(`工作流执行结束但未成功: ${latest.conclusion}`);
      }
      setSyncModalStatus(`GitHub Actions 运行中（${latest.status}）...`);
    }

    if (completed) {
      setSyncModalStatus("私有仓库同步完成！正在等待 Pages 更新并刷新列表...", "ok");
      await new Promise((r) => setTimeout(r, 3500));
      await loadData(true);
      setSyncModalStatus("已同步并刷新最新仓库清单！", "ok");
    } else {
      setSyncModalStatus("工作流仍在后台运行，请稍后点击右上角“刷新”查看最新结果。", "ok");
    }
  } catch (err) {
    setSyncModalStatus(err.message || "触发同步失败", "err");
  } finally {
    els.syncTriggerBtn.disabled = false;
    els.syncTriggerBtn.textContent = "立即触发同步";
  }
}

initTheme();
bindEvents();
loadData(false);
