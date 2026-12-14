(function () {
  const STORAGE_KEY = "tolzy_campus_cup_v1";
  const ORGANIZER_PIN = "2027";

  function readData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          players: Array.isArray(parsed.players) ? parsed.players : [],
          fixtures: Array.isArray(parsed.fixtures) ? parsed.fixtures : []
        };
      }
    } catch (err) {
      console.error("Storage read error:", err);
    }
    return { players: [], fixtures: [] };
  }

  function writeData(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (err) {
      console.error("Storage write error:", err);
    }
  }

  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatSchedule(fx, nowMs = Date.now()) {
    if (fx.kickoffIso) {
      const dt = new Date(fx.kickoffIso);
      if (!Number.isNaN(dt.getTime())) {
        const dateStr = dt
          .toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })
          .toUpperCase();
        const timeStr = dt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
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

  function buildStandings(data) {
    const map = new Map();
    data.players.forEach((p) => {
      map.set(p.id, {
        id: p.id,
        gamerTag: p.gamerTag || "TBD",
        club: p.club || "TBD",
        whatsapp: p.whatsapp || "-",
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
      const home = map.get(fx.homeId);
      const away = map.get(fx.awayId);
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

    const rows = Array.from(map.values());
    rows.forEach((r) => {
      r.gd = r.gf - r.ga;
    });
    return rows;
  }

  document.addEventListener("DOMContentLoaded", () => {
    const pinGate = document.getElementById("pinGate");
    const adminWorkspace = document.getElementById("adminWorkspace");
    const pinForm = document.getElementById("pinForm");
    const pinFeedback = document.getElementById("pinFeedback");
    const lockAdminBtn = document.getElementById("lockAdminBtn");

    let editingFixtureId = null;

    function setUnlocked(unlocked) {
      if (unlocked) {
        sessionStorage.setItem("tolzy_admin_unlocked", "1");
        pinGate?.classList.add("hidden");
        adminWorkspace?.classList.remove("hidden");
        lockAdminBtn?.classList.remove("hidden");
        refreshAdminDashboard();
      } else {
        sessionStorage.removeItem("tolzy_admin_unlocked");
        pinGate?.classList.remove("hidden");
        adminWorkspace?.classList.add("hidden");
        lockAdminBtn?.classList.add("hidden");
      }
    }

    if (sessionStorage.getItem("tolzy_admin_unlocked") === "1") {
      setUnlocked(true);
    }

    pinForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const entered = document.getElementById("pinInput")?.value.trim() || "";
      if (pinFeedback) pinFeedback.classList.remove("is-error", "is-success");

      if (entered === ORGANIZER_PIN) {
        setUnlocked(true);
      } else if (pinFeedback) {
        pinFeedback.textContent = "Incorrect PIN. Try again.";
        pinFeedback.classList.add("is-error");
      }
    });

    lockAdminBtn?.addEventListener("click", () => setUnlocked(false));

    const fxHomeSelect = document.getElementById("fxHomeSelect");
    const fxAwaySelect = document.getElementById("fxAwaySelect");
    const fxLocalTimeInput = document.getElementById("fxLocalTimeInput");
    const fxPublishedCheckbox = document.getElementById("fxPublishedCheckbox");
    const fixtureFormModeLabel = document.getElementById("fixtureFormModeLabel");
    const cancelEditFixtureBtn = document.getElementById("cancelEditFixtureBtn");
    const scoreFixtureSelect = document.getElementById("scoreFixtureSelect");
    const homeScoreLabel = document.getElementById("homeScoreLabel");
    const awayScoreLabel = document.getElementById("awayScoreLabel");
    const homeGoalsInput = document.getElementById("homeGoalsInput");
    const awayGoalsInput = document.getElementById("awayGoalsInput");
    const adminPlayersBody = document.getElementById("adminPlayersBody");
    const adminFixturesBody = document.getElementById("adminFixturesBody");

    function resetFixtureForm() {
      editingFixtureId = null;
      if (fixtureFormModeLabel) fixtureFormModeLabel.textContent = "Add / Edit Single Fixture";
      if (cancelEditFixtureBtn) cancelEditFixtureBtn.classList.add("hidden");
      if (fxLocalTimeInput) fxLocalTimeInput.value = "";
      if (fxPublishedCheckbox) fxPublishedCheckbox.checked = true;
    }

    cancelEditFixtureBtn?.addEventListener("click", resetFixtureForm);

    function updateScoreLabels() {
      if (!scoreFixtureSelect || !homeScoreLabel || !awayScoreLabel) return;
      const data = readData();
      const fx = data.fixtures.find((f) => f.id === scoreFixtureSelect.value);

      if (!fx) {
        homeScoreLabel.textContent = "Home Goals";
        awayScoreLabel.textContent = "Away Goals";
        if (homeGoalsInput) homeGoalsInput.value = 0;
        if (awayGoalsInput) awayGoalsInput.value = 0;
        return;
      }

      const home = data.players.find((p) => p.id === fx.homeId);
      const away = data.players.find((p) => p.id === fx.awayId);
      homeScoreLabel.textContent = `${home ? home.gamerTag : "Home"} Goals`;
      awayScoreLabel.textContent = `${away ? away.gamerTag : "Away"} Goals`;
      if (homeGoalsInput) homeGoalsInput.value = fx.homeGoals ?? 0;
      if (awayGoalsInput) awayGoalsInput.value = fx.awayGoals ?? 0;
    }

    function refreshAdminDashboard() {
      const data = readData();
      const playerMap = new Map(data.players.map((p) => [p.id, p]));
      const prevSelectedScoreFx = scoreFixtureSelect?.value || "";

      if (fxHomeSelect && fxAwaySelect) {
        if (data.players.length === 0) {
          fxHomeSelect.innerHTML = '<option value="">No registered players yet</option>';
          fxAwaySelect.innerHTML = '<option value="">No registered players yet</option>';
        } else {
          const opts = data.players
            .map((p) => `<option value="${esc(p.id)}">${esc(p.gamerTag)} (${esc(p.club)})</option>`)
            .join("");
          fxHomeSelect.innerHTML = opts;
          fxAwaySelect.innerHTML = opts;
          if (!editingFixtureId && data.players.length > 1) {
            fxAwaySelect.selectedIndex = 1;
          }
        }
      }

      if (scoreFixtureSelect) {
        if (data.fixtures.length === 0) {
          scoreFixtureSelect.innerHTML = '<option value="">No fixtures available</option>';
        } else {
          scoreFixtureSelect.innerHTML = data.fixtures
            .map((fx) => {
              const h = playerMap.get(fx.homeId)?.gamerTag || "TBD";
              const a = playerMap.get(fx.awayId)?.gamerTag || "TBD";
              const status = fx.played ? `[${fx.homeGoals} - ${fx.awayGoals}]` : "[Pending]";
              return `<option value="${esc(fx.id)}">${esc(h)} vs ${esc(a)} ${status}</option>`;
            })
            .join("");
          if (prevSelectedScoreFx && data.fixtures.some((f) => f.id === prevSelectedScoreFx)) {
            scoreFixtureSelect.value = prevSelectedScoreFx;
          }
        }
      }

      updateScoreLabels();

      const rows = buildStandings(data).sort((a, b) => {
        if (b.pts !== a.pts) return b.pts - a.pts;
        if (b.gd !== a.gd) return b.gd - a.gd;
        return b.gf - a.gf;
      });

      if (adminPlayersBody) {
        if (rows.length === 0) {
          adminPlayersBody.innerHTML =
            '<tr><td colspan="13">No registered players yet. Register a gamer on index.html and they will appear here at 0 PTS.</td></tr>';
        } else {
          adminPlayersBody.innerHTML = rows
            .map((r, idx) => {
              const gdStr = r.gd > 0 ? `+${r.gd}` : String(r.gd);
              return `
                <tr>
                  <td><strong>${idx + 1}</strong></td>
                  <td><strong>${esc(r.gamerTag)}</strong></td>
                  <td>${esc(r.club)}</td>
                  <td>${esc(r.whatsapp)}</td>
                  <td class="num">${r.mp}</td>
                  <td class="num">${r.w}</td>
                  <td class="num">${r.d}</td>
                  <td class="num">${r.l}</td>
                  <td class="num">${r.gf}</td>
                  <td class="num">${r.ga}</td>
                  <td class="num">${gdStr}</td>
                  <td class="num"><strong>${r.pts}</strong></td>
                  <td>
                    <button type="button" class="btn-danger-sm" data-remove-player="${esc(r.id)}">
                      Remove
                    </button>
                  </td>
                </tr>
              `;
            })
            .join("");
        }
      }

      const nowMs = Date.now();
      if (adminFixturesBody) {
        if (data.fixtures.length === 0) {
          adminFixturesBody.innerHTML = '<tr><td colspan="6">No fixtures created yet.</td></tr>';
        } else {
          adminFixturesBody.innerHTML = data.fixtures
            .map((fx) => {
              const h = playerMap.get(fx.homeId)?.gamerTag || "TBD";
              const a = playerMap.get(fx.awayId)?.gamerTag || "TBD";
              const schedule = formatSchedule(fx, nowMs);
              const scoreText = fx.played
                ? `${fx.homeGoals} - ${fx.awayGoals}`
                : schedule.isLive
                  ? "LIVE"
                  : "VS";
              const pubLabel = fx.published !== false ? "Published" : "Draft";

              return `
                <tr>
                  <td><strong>${esc(h)}</strong></td>
                  <td><strong>${esc(scoreText)}</strong></td>
                  <td><strong>${esc(a)}</strong></td>
                  <td>${esc(`${schedule.dateStr} • ${schedule.timeStr}`)}</td>
                  <td>${esc(pubLabel)}</td>
                  <td>
                    <div class="action-cell-group">
                      <button type="button" class="btn-edit-sm" data-edit-fixture="${esc(fx.id)}">Edit</button>
                      <button type="button" class="btn-danger-sm" data-remove-fixture="${esc(fx.id)}">Delete</button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join("");
        }
      }
    }

    scoreFixtureSelect?.addEventListener("change", updateScoreLabels);

    // Randomly Auto-Generate Fixtures: Max 3 matches against 3 different opponents per player
    document.getElementById("generateRandomFixturesBtn")?.addEventListener("click", () => {
      const fb = document.getElementById("adminFixtureFeedback");
      fb?.classList.remove("is-error", "is-success");

      const data = readData();
      if (data.players.length < 2) {
        if (fb) {
          fb.textContent = "Need at least 2 registered players before generating fixtures.";
          fb.classList.add("is-error");
        }
        return;
      }

      const MAX_MATCHES_PER_PLAYER = 3;
      const players = [...data.players];

      for (let i = players.length - 1; i > 0; i -= 1) {
        const randIdx = Math.floor(Math.random() * (i + 1));
        [players[i], players[randIdx]] = [players[randIdx], players[i]];
      }

      const matchCount = new Map(players.map((p) => [p.id, 0]));
      const opponentsPlayed = new Map(players.map((p) => [p.id, new Set()]));
      const pairs = [];

      for (let i = 0; i < players.length; i += 1) {
        const p1 = players[i];
        if (matchCount.get(p1.id) >= MAX_MATCHES_PER_PLAYER) continue;

        const candidates = players.filter(
          (p2) =>
            p2.id !== p1.id &&
            matchCount.get(p2.id) < MAX_MATCHES_PER_PLAYER &&
            !opponentsPlayed.get(p1.id).has(p2.id)
        );

        for (let k = candidates.length - 1; k > 0; k -= 1) {
          const r = Math.floor(Math.random() * (k + 1));
          [candidates[k], candidates[r]] = [candidates[r], candidates[k]];
        }

        candidates.sort((a, b) => matchCount.get(a.id) - matchCount.get(b.id));

        for (let j = 0; j < candidates.length; j += 1) {
          if (matchCount.get(p1.id) >= MAX_MATCHES_PER_PLAYER) break;
          const p2 = candidates[j];
          if (matchCount.get(p2.id) >= MAX_MATCHES_PER_PLAYER) continue;

          const homeFirst = Math.random() < 0.5;
          pairs.push({
            homeId: homeFirst ? p1.id : p2.id,
            awayId: homeFirst ? p2.id : p1.id
          });

          matchCount.set(p1.id, matchCount.get(p1.id) + 1);
          matchCount.set(p2.id, matchCount.get(p2.id) + 1);
          opponentsPlayed.get(p1.id).add(p2.id);
          opponentsPlayed.get(p2.id).add(p1.id);
        }
      }

      for (let i = pairs.length - 1; i > 0; i -= 1) {
        const randIdx = Math.floor(Math.random() * (i + 1));
        [pairs[i], pairs[randIdx]] = [pairs[randIdx], pairs[i]];
      }

      const defaultKickoff = document.getElementById("randomKickoffInput")?.value || "";
      const hasKickoff = Boolean(defaultKickoff);

      data.fixtures = pairs.map((pair, idx) => ({
        id: "fx_" + Date.now() + "_" + idx,
        homeId: pair.homeId,
        awayId: pair.awayId,
        kickoffIso: defaultKickoff,
        matchDate: "",
        matchTime: "",
        homeGoals: null,
        awayGoals: null,
        played: false,
        published: hasKickoff
      }));

      resetFixtureForm();
      writeData(data);
      if (fb) {
        fb.textContent = hasKickoff
          ? `Generated ${pairs.length} random fixtures (max 3 opponents per player) and published.`
          : `Generated ${pairs.length} random fixtures (max 3 opponents per player). Set kickoff times and publish.`;
        fb.classList.add("is-success");
      }
      refreshAdminDashboard();
    });

    document.getElementById("adminFixtureForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const fb = document.getElementById("adminFixtureFeedback");
      fb?.classList.remove("is-error", "is-success");

      const homeId = fxHomeSelect?.value || "";
      const awayId = fxAwaySelect?.value || "";
      const kickoffIso = fxLocalTimeInput?.value || "";
      const published = Boolean(fxPublishedCheckbox?.checked);

      if (!homeId || !awayId || homeId === awayId) {
        if (fb) {
          fb.textContent = "Select two different players.";
          fb.classList.add("is-error");
        }
        return;
      }

      const data = readData();
      if (editingFixtureId) {
        const existing = data.fixtures.find((f) => f.id === editingFixtureId);
        if (existing) {
          existing.homeId = homeId;
          existing.awayId = awayId;
          existing.kickoffIso = kickoffIso;
          existing.published = published;
        }
        if (fb) {
          fb.textContent = published
            ? "Fixture updated and published to the public site."
            : "Fixture updated (saved as draft).";
          fb.classList.add("is-success");
        }
      } else {
        data.fixtures.push({
          id: "fx_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5),
          homeId,
          awayId,
          kickoffIso,
          matchDate: "",
          matchTime: "",
          homeGoals: null,
          awayGoals: null,
          played: false,
          published
        });
        if (fb) {
          fb.textContent = published
            ? "Fixture scheduled and published to the public site."
            : "Fixture saved (toggle Publish to show on public site).";
          fb.classList.add("is-success");
        }
      }

      writeData(data);
      resetFixtureForm();
      refreshAdminDashboard();
    });

    document.getElementById("adminScoreForm")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const fb = document.getElementById("adminScoreFeedback");
      fb?.classList.remove("is-error", "is-success");

      const fxId = scoreFixtureSelect?.value || "";
      if (!fxId) {
        if (fb) {
          fb.textContent = "Select a fixture before entering a scoreline.";
          fb.classList.add("is-error");
        }
        return;
      }

      const data = readData();
      const fx = data.fixtures.find((f) => f.id === fxId);
      if (!fx) return;

      fx.homeGoals = Math.max(0, parseInt(homeGoalsInput?.value ?? "0", 10) || 0);
      fx.awayGoals = Math.max(0, parseInt(awayGoalsInput?.value ?? "0", 10) || 0);
      fx.played = true;
      fx.published = true;

      writeData(data);
      if (fb) {
        fb.textContent = "Scoreline saved. Table standings, GD, and stats recalculated automatically.";
        fb.classList.add("is-success");
      }
      refreshAdminDashboard();
    });

    adminPlayersBody?.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-remove-player]");
      if (!btn) return;
      const playerId = btn.getAttribute("data-remove-player");
      if (!confirm("Remove this player and their fixtures?")) return;

      const data = readData();
      data.players = data.players.filter((p) => p.id !== playerId);
      data.fixtures = data.fixtures.filter((f) => f.homeId !== playerId && f.awayId !== playerId);
      writeData(data);
      refreshAdminDashboard();
    });

    adminFixturesBody?.addEventListener("click", (event) => {
      const editBtn = event.target.closest("[data-edit-fixture]");
      if (editBtn) {
        const fxId = editBtn.getAttribute("data-edit-fixture");
        const data = readData();
        const fx = data.fixtures.find((f) => f.id === fxId);
        if (!fx) return;

        editingFixtureId = fx.id;
        if (fxHomeSelect) fxHomeSelect.value = fx.homeId;
        if (fxAwaySelect) fxAwaySelect.value = fx.awayId;
        if (fxLocalTimeInput) fxLocalTimeInput.value = fx.kickoffIso || "";
        if (fxPublishedCheckbox) fxPublishedCheckbox.checked = fx.published !== false;
        if (fixtureFormModeLabel) fixtureFormModeLabel.textContent = "Editing Fixture";
        if (cancelEditFixtureBtn) cancelEditFixtureBtn.classList.remove("hidden");
        fxHomeSelect?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }

      const delBtn = event.target.closest("[data-remove-fixture]");
      if (delBtn) {
        const fxId = delBtn.getAttribute("data-remove-fixture");
        if (!confirm("Delete this fixture?")) return;

        const data = readData();
        data.fixtures = data.fixtures.filter((f) => f.id !== fxId);
        if (editingFixtureId === fxId) resetFixtureForm();
        writeData(data);
        refreshAdminDashboard();
      }
    });

    document.getElementById("adminExportCsvBtn")?.addEventListener("click", () => {
      const data = readData();
      const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const headers = ["Gamer Tag", "WhatsApp", "Club", "Entry Fee (NGN)", "Registered At"];
      const lines = [
        headers.map(csvCell).join(","),
        ...data.players.map((p) =>
          [p.gamerTag || "", p.whatsapp || "", p.club || "", p.entryFee || 2000, p.createdAt || ""]
            .map(csvCell)
            .join(",")
        )
      ];

      const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "tolzy-campus-cup-players.csv";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    });

    document.getElementById("clearAllDataBtn")?.addEventListener("click", () => {
      if (!confirm("Clear all players and fixtures?")) return;
      writeData({ players: [], fixtures: [] });
      resetFixtureForm();
      refreshAdminDashboard();
    });

    window.addEventListener("storage", (event) => {
      if (event.key === STORAGE_KEY) {
        refreshAdminDashboard();
      }
    });

    refreshAdminDashboard();
  });
})();