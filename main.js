const TOLZY_STORAGE_KEY = "tolzy_campus_cup_v1";

function getTolzyData() {
  try {
    const raw = localStorage.getItem(TOLZY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        players: Array.isArray(parsed.players) ? parsed.players : [],
        fixtures: Array.isArray(parsed.fixtures) ? parsed.fixtures : []
      };
    }
  } catch (err) {
    console.warn("Unable to read tournament storage:", err);
  }
  return { players: [], fixtures: [] };
}

function saveTolzyData(data) {
  try {
    localStorage.setItem(TOLZY_STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn("Unable to save tournament storage:", err);
  }
}

function escapeText(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getClubInitials(clubName) {
  const words = String(clubName || "FC")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "FC";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function formatLocalSchedule(fx, nowMs = Date.now()) {
  if (fx.kickoffIso) {
    const dt = new Date(fx.kickoffIso);
    if (!Number.isNaN(dt.getTime())) {
      const dateStr = dt
        .toLocaleDateString(undefined, {
          weekday: "short",
          day: "numeric",
          month: "short"
        })
        .toUpperCase();
      const timeStr = dt.toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit"
      });
      const diffMins = (nowMs - dt.getTime()) / 60000;
      const isLive = Boolean(fx.published) && !fx.played && diffMins >= 0 && diffMins <= 150;
      return { dateStr, timeStr, isLive };
    }
  }

  return {
    dateStr: fx.matchDate || "TBD",
    timeStr: fx.matchTime || "TBD",
    isLive: Boolean(fx.published) && !fx.played && Boolean(fx.forceLive)
  };
}

function computeStandingsRows(data) {
  const statsMap = new Map();

  data.players.forEach((player) => {
    statsMap.set(player.id, {
      id: player.id,
      gamerTag: player.gamerTag || "TBD",
      club: player.club || "TBD",
      mp: 0,
      w: 0,
      d: 0,
      l: 0,
      gf: 0,
      ga: 0,
      gd: 0,
      pts: 0
    });
  });

  data.fixtures.forEach((fx) => {
    if (!fx.played || fx.homeGoals === null || fx.awayGoals === null) return;
    const home = statsMap.get(fx.homeId);
    const away = statsMap.get(fx.awayId);
    if (!home || !away) return;

    const hg = Math.max(0, Number(fx.homeGoals) || 0);
    const ag = Math.max(0, Number(fx.awayGoals) || 0);

    home.mp += 1;
    away.mp += 1;
    home.gf += hg;
    home.ga += ag;
    away.gf += ag;
    away.ga += hg;

    if (hg > ag) {
      home.w += 1;
      home.pts += 3;
      away.l += 1;
    } else if (ag > hg) {
      away.w += 1;
      away.pts += 3;
      home.l += 1;
    } else {
      home.d += 1;
      away.d += 1;
      home.pts += 1;
      away.pts += 1;
    }
  });

  const rows = Array.from(statsMap.values());
  rows.forEach((r) => {
    r.gd = r.gf - r.ga;
  });
  return rows;
}

document.addEventListener("DOMContentLoaded", () => {
  const mobileToggle = document.getElementById("mobileToggle");
  const navMenu = document.getElementById("navMenu");

  if (mobileToggle && navMenu) {
    mobileToggle.addEventListener("click", () => {
      const expanded = mobileToggle.getAttribute("aria-expanded") === "true";
      mobileToggle.setAttribute("aria-expanded", String(!expanded));
      navMenu.classList.toggle("is-open", !expanded);
    });

    navMenu.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", () => {
        mobileToggle.setAttribute("aria-expanded", "false");
        navMenu.classList.remove("is-open");
      });
    });

    document.addEventListener("click", (event) => {
      if (!navMenu.contains(event.target) && !mobileToggle.contains(event.target)) {
        mobileToggle.setAttribute("aria-expanded", "false");
        navMenu.classList.remove("is-open");
      }
    });
  }

  const fixturesBoard = document.getElementById("fixturesBoard");
  function renderPublicFixtures(data) {
    if (!fixturesBoard) return;

    const publishedFixtures = data.fixtures.filter((fx) => fx.published !== false);

    if (publishedFixtures.length === 0) {
      const tbdSlots = [1, 2, 3, 4];
      fixturesBoard.innerHTML = tbdSlots
        .map(
          (slot) => `
          <div class="fixture-row" role="group" aria-label="Fixture ${slot}: TBD versus TBD">
            <div class="fixture-sides">
              <div class="fixture-competitor">
                <span class="club-emblem-slot" aria-hidden="true">FC</span>
                <span class="competitor-tag">TBD</span>
                <span class="competitor-club">TBD</span>
              </div>
              <span class="fixture-vs" aria-hidden="true">VS</span>
              <div class="fixture-competitor">
                <span class="club-emblem-slot" aria-hidden="true">FC</span>
                <span class="competitor-tag">TBD</span>
                <span class="competitor-club">TBD</span>
              </div>
            </div>
            <div class="fixture-time-panel">
              <span class="fixture-time-date">TBD</span>
              <span class="fixture-time-clock">TBD</span>
            </div>
          </div>
        `
        )
        .join("");
      return;
    }

    const playerById = new Map(data.players.map((p) => [p.id, p]));
    const nowMs = Date.now();

    fixturesBoard.innerHTML = publishedFixtures
      .map((fx) => {
        const home = playerById.get(fx.homeId) || { gamerTag: "TBD", club: "TBD" };
        const away = playerById.get(fx.awayId) || { gamerTag: "TBD", club: "TBD" };
        const schedule = formatLocalSchedule(fx, nowMs);
        const centerText = fx.played ? `${fx.homeGoals} - ${fx.awayGoals}` : "VS";

        const statusBadge = schedule.isLive
          ? '<span class="live-pill">LIVE</span>'
          : `<span class="fixture-time-date">${fx.played ? "FULL TIME" : escapeText(schedule.dateStr)}</span>`;

        const bottomTime = fx.played
          ? escapeText(schedule.timeStr || "FINAL")
          : escapeText(schedule.timeStr);

        return `
          <div class="fixture-row ${schedule.isLive ? "is-live" : ""}" role="group" aria-label="${escapeText(home.gamerTag)} versus ${escapeText(away.gamerTag)}">
            <div class="fixture-sides">
              <div class="fixture-competitor">
                <span class="club-emblem-slot" aria-hidden="true">${escapeText(getClubInitials(home.club))}</span>
                <span class="competitor-tag">${escapeText(home.gamerTag)}</span>
                <span class="competitor-club">${escapeText(home.club)}</span>
              </div>

              <span class="fixture-vs" aria-hidden="true">${centerText}</span>

              <div class="fixture-competitor">
                <span class="club-emblem-slot" aria-hidden="true">${escapeText(getClubInitials(away.club))}</span>
                <span class="competitor-tag">${escapeText(away.gamerTag)}</span>
                <span class="competitor-club">${escapeText(away.club)}</span>
              </div>
            </div>
            <div class="fixture-time-panel ${schedule.isLive ? "is-live-panel" : ""}">
              ${statusBadge}
              <span class="fixture-time-clock">${bottomTime}</span>
            </div>
          </div>
        `;
      })
      .join("");
  }

  const standingsBody = document.getElementById("standingsBody");
  const filterButtons = document.querySelectorAll(".filter-btn");
  let activeSort = "pts";

  function renderStandings(rows, data) {
    if (!standingsBody) return;

    const playersWithFixtures = new Set();
    data.fixtures.forEach((fx) => {
      if (fx.homeId) playersWithFixtures.add(fx.homeId);
      if (fx.awayId) playersWithFixtures.add(fx.awayId);
    });

    const fixtureRows = rows.filter((r) => playersWithFixtures.has(r.id));

    if (fixtureRows.length === 0) {
      standingsBody.innerHTML =
        '<tr><td colspan="11">No standings data yet. Players will appear once fixtures are assigned.</td></tr>';
      return;
    }

    const sorted = [...fixtureRows].sort((a, b) => {
      if (activeSort === "gf") {
        if (b.gf !== a.gf) return b.gf - a.gf;
        if (b.pts !== a.pts) return b.pts - a.pts;
        return b.gd - a.gd;
      }
      if (activeSort === "ga") {
        if (a.ga !== b.ga) return a.ga - b.ga;
        if (b.pts !== a.pts) return b.pts - a.pts;
        return b.gd - a.gd;
      }
      if (b.pts !== a.pts) return b.pts - a.pts;
      if (b.gd !== a.gd) return b.gd - a.gd;
      return b.gf - a.gf;
    });

    standingsBody.innerHTML = sorted
      .map((row, index) => {
        const rank = index + 1;
        let rowClass = "is-outside";
        let rankLabel = String(rank);

        if (rank === 1) {
          rowClass = "is-gold";
          rankLabel = "🥇 1";
        } else if (rank === 2) {
          rowClass = "is-silver";
          rankLabel = "🥈 2";
        } else if (rank === 3) {
          rowClass = "is-bronze";
          rankLabel = "🥉 3";
        } else if (rank <= 8) {
          rowClass = "is-top8";
        }

        const gdFormatted = row.gd > 0 ? `+${row.gd}` : String(row.gd);

        return `
          <tr class="${rowClass}">
            <td><span class="rank-badge">${rankLabel}</span></td>
            <td><strong>${escapeText(row.gamerTag)}</strong></td>
            <td>${escapeText(row.club)}</td>
            <td class="num">${row.mp}</td>
            <td class="num">${row.w}</td>
            <td class="num">${row.d}</td>
            <td class="num">${row.l}</td>
            <td class="num">${row.gf}</td>
            <td class="num">${row.ga}</td>
            <td class="num">${gdFormatted}</td>
            <td class="num pts-cell">${row.pts}</td>
          </tr>
        `;
      })
      .join("");
  }

  const statBestTeamList = document.getElementById("statBestTeamList");
  const statGoalsScoredList = document.getElementById("statGoalsScoredList");
  const statGoalsConcededList = document.getElementById("statGoalsConcededList");

  function renderStatList(container, items, formatValue) {
    if (!container) return;
    if (items.length === 0) {
      container.innerHTML = '<li class="stat-empty">No matches played yet.</li>';
      return;
    }

    container.innerHTML = items
      .slice(0, 3)
      .map((item, idx) => {
        const rank = idx + 1;
        return `
          <li class="stat-rank-item ${rank === 1 ? "is-first" : ""}">
            <div class="stat-rank-left">
              <span class="stat-pos">${rank}</span>
              <div class="stat-player-info">
                <span class="stat-player-tag">${escapeText(item.gamerTag)}</span>
                <span class="stat-player-club">${escapeText(item.club)}</span>
              </div>
            </div>
            <span class="stat-value-pill">${escapeText(formatValue(item))}</span>
          </li>
        `;
      })
      .join("");
  }

  function renderStats(rows) {
    const activePlayers = rows
      .filter((p) => p.mp > 0)
      .map((p) => ({
        ...p,
        ratingPerGame: Math.max(1, Math.min(10, 5 + (p.pts * 1.1 + p.gd * 0.35) / p.mp))
      }));

    const byRating = [...activePlayers].sort((a, b) => {
      if (b.ratingPerGame !== a.ratingPerGame) return b.ratingPerGame - a.ratingPerGame;
      return b.pts - a.pts;
    });

    const byGoalsScored = [...activePlayers].sort((a, b) => {
      if (b.gf !== a.gf) return b.gf - a.gf;
      return b.gd - a.gd;
    });

    const byGoalsConceded = [...activePlayers].sort((a, b) => {
      if (a.ga !== b.ga) return a.ga - b.ga;
      return b.mp - a.mp;
    });

    renderStatList(statBestTeamList, byRating, (p) => `${p.ratingPerGame.toFixed(2)} / gm`);
    renderStatList(statGoalsScoredList, byGoalsScored, (p) => `${p.gf} GF`);
    renderStatList(statGoalsConcededList, byGoalsConceded, (p) => `${p.ga} GA`);
  }

  function syncPublicPage() {
    const data = getTolzyData();
    const rows = computeStandingsRows(data);
    renderPublicFixtures(data);
    renderStandings(rows, data);
    renderStats(rows);
  }

  filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeSort = btn.dataset.sort || "pts";
      filterButtons.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      syncPublicPage();
    });
  });

  const registrationForm = document.getElementById("registrationForm");
  const registrationFeedback = document.getElementById("registrationFeedback");

  if (registrationForm && registrationFeedback) {
    registrationForm.addEventListener("submit", (event) => {
      event.preventDefault();

      const gamerTag = document.getElementById("gamerTag")?.value.trim() || "";
      const whatsappNumber = document.getElementById("whatsappNumber")?.value.trim() || "";
      const fcClub = document.getElementById("fcClub")?.value.trim() || "";
      const digitsOnly = whatsappNumber.replace(/\D/g, "");

      registrationFeedback.classList.remove("is-error", "is-success");

      if (gamerTag.length < 2) {
        registrationFeedback.textContent = "Enter a valid gamer tag or nickname.";
        registrationFeedback.classList.add("is-error");
        return;
      }

      if (digitsOnly.length < 10) {
        registrationFeedback.textContent = "Enter a valid WhatsApp phone number.";
        registrationFeedback.classList.add("is-error");
        return;
      }

      if (fcClub.length < 2) {
        registrationFeedback.textContent = "Enter your preferred FC 27 club.";
        registrationFeedback.classList.add("is-error");
        return;
      }

      const data = getTolzyData();
      if (data.players.some((p) => p.gamerTag.toLowerCase() === gamerTag.toLowerCase())) {
        registrationFeedback.textContent = `${gamerTag} is already registered.`;
        registrationFeedback.classList.add("is-error");
        return;
      }

      data.players.push({
        id: "plr_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
        gamerTag,
        whatsapp: whatsappNumber,
        club: fcClub,
        entryFee: 2000,
        createdAt: new Date().toISOString()
      });

      saveTolzyData(data);
      syncPublicPage();

      registrationFeedback.textContent = `Registration submitted for ${gamerTag} (${fcClub})! Organizers will reach out on WhatsApp.`;
      registrationFeedback.classList.add("is-success");
      registrationForm.reset();
    });
  }

  setInterval(() => {
    renderPublicFixtures(getTolzyData());
  }, 30000);

  window.addEventListener("storage", (event) => {
    if (event.key === TOLZY_STORAGE_KEY) {
      syncPublicPage();
    }
  });

  syncPublicPage();
});