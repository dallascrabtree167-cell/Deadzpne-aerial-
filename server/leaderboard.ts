import fs from 'fs';
import path from 'path';
import type { LeaderboardEntry } from '../src/shared/gameTypes.ts';

const LEADERBOARD_FILE = path.resolve(process.cwd(), 'server', 'leaderboard.json');

export class LeaderboardStore {
  private entries = new Map<string, LeaderboardEntry>();

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(LEADERBOARD_FILE)) {
        const raw = fs.readFileSync(LEADERBOARD_FILE, 'utf8');
        const list = JSON.parse(raw) as LeaderboardEntry[];
        if (Array.isArray(list)) {
          for (const item of list) {
            if (item && typeof item.gamertag === 'string') {
              this.entries.set(item.gamertag.toLowerCase(), {
                ...item,
                rankedPoints: typeof item.rankedPoints === 'number' ? Math.max(0, Math.floor(item.rankedPoints)) : 0,
              });
            }
          }
        }
      }
    } catch {
      // Ignore corrupt file and start fresh
    }
  }

  private save(): void {
    try {
      fs.mkdirSync(path.dirname(LEADERBOARD_FILE), { recursive: true });
      const data = Array.from(this.entries.values());
      fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch {
      // Ignore write failures
    }
  }

  public getRankedPoints(gamertag: string): number {
    const clean = gamertag.trim().slice(0, 18);
    if (!clean) return 0;
    const entry = this.entries.get(clean.toLowerCase());
    return entry ? Math.max(0, Math.floor(entry.rankedPoints ?? 0)) : 0;
  }

  public syncMinRankedPoints(gamertag: string, clientPoints: number): number {
    const clean = gamertag.trim().slice(0, 18);
    const safeClient = Math.max(0, Math.floor(clientPoints || 0));
    if (!clean) return safeClient;
    const key = clean.toLowerCase();
    const prev = this.entries.get(key);
    if (!prev) {
      this.entries.set(key, {
        gamertag: clean,
        bestKills: 0,
        totalKills: 0,
        bestRound: 1,
        rankedPoints: safeClient,
        updatedAt: Date.now(),
      });
      this.save();
      return safeClient;
    }
    // Authoritative server value persists trophy losses; only seed if server still has 0
    if ((prev.rankedPoints ?? 0) === 0 && safeClient > 0 && prev.totalKills === 0 && prev.bestRound <= 1) {
      prev.rankedPoints = safeClient;
      prev.updatedAt = Date.now();
      this.save();
    }
    return Math.max(0, Math.floor(prev.rankedPoints ?? 0));
  }

  public addRankedPoints(gamertag: string, delta: number): number {
    const clean = gamertag.trim().slice(0, 18);
    const signedDelta = Number.isFinite(delta) ? Math.trunc(delta) : 0;
    if (!clean) return Math.max(0, signedDelta);
    const key = clean.toLowerCase();
    const prev = this.entries.get(key);
    if (!prev) {
      const nextPoints = Math.max(0, signedDelta);
      this.entries.set(key, {
        gamertag: clean,
        bestKills: 0,
        totalKills: 0,
        bestRound: 1,
        rankedPoints: nextPoints,
        updatedAt: Date.now(),
      });
      this.save();
      return nextPoints;
    }
    prev.rankedPoints = Math.max(0, Math.floor((prev.rankedPoints ?? 0) + signedDelta));
    prev.updatedAt = Date.now();
    this.save();
    return prev.rankedPoints;
  }

  private getSortedByRank(): LeaderboardEntry[] {
    return Array.from(this.entries.values()).sort(
      (a, b) =>
        (b.rankedPoints ?? 0) - (a.rankedPoints ?? 0) ||
        b.totalKills - a.totalKills ||
        b.bestRound - a.bestRound
    );
  }

  public getRankedPosition(gamertag: string): number | undefined {
    const clean = gamertag.trim().toLowerCase();
    if (!clean) return undefined;
    const sorted = this.getSortedByRank();
    const idx = sorted.findIndex((e) => e.gamertag.toLowerCase() === clean);
    return idx >= 0 ? idx + 1 : undefined;
  }

  private buildRankMap(): Map<string, number> {
    const map = new Map<string, number>();
    const sorted = this.getSortedByRank();
    for (let i = 0; i < sorted.length; i++) {
      map.set(sorted[i].gamertag.toLowerCase(), i + 1);
    }
    return map;
  }

  public recordProgress(gamertag: string, runKills: number, roundReached: number): void {
    const clean = gamertag.trim().slice(0, 18);
    if (!clean) return;
    const key = clean.toLowerCase();
    const prev = this.entries.get(key);

    if (!prev) {
      this.entries.set(key, {
        gamertag: clean,
        bestKills: Math.max(0, runKills),
        totalKills: Math.max(0, runKills),
        bestRound: Math.max(1, roundReached),
        rankedPoints: 0,
        updatedAt: Date.now(),
      });
    } else {
      prev.bestKills = Math.max(prev.bestKills, runKills);
      prev.bestRound = Math.max(prev.bestRound, roundReached);
      prev.updatedAt = Date.now();
    }
    this.save();
  }

  public addKill(gamertag: string, runKills: number, currentRound: number): void {
    const clean = gamertag.trim().slice(0, 18);
    if (!clean) return;
    const key = clean.toLowerCase();
    const prev = this.entries.get(key);
    if (!prev) {
      this.entries.set(key, {
        gamertag: clean,
        bestKills: Math.max(1, runKills),
        totalKills: 1,
        bestRound: Math.max(1, currentRound),
        rankedPoints: 0,
        updatedAt: Date.now(),
      });
    } else {
      prev.totalKills += 1;
      prev.bestKills = Math.max(prev.bestKills, runKills);
      prev.bestRound = Math.max(prev.bestRound, currentRound);
      prev.updatedAt = Date.now();
    }
    this.save();
  }

  public getTopByKills(limit = 20): LeaderboardEntry[] {
    const rankMap = this.buildRankMap();
    return Array.from(this.entries.values())
      .sort((a, b) => b.totalKills - a.totalKills || b.bestRound - a.bestRound)
      .slice(0, limit)
      .map((entry) => ({
        ...entry,
        leaderboardRank: rankMap.get(entry.gamertag.toLowerCase()),
      }));
  }

  public getTopByRounds(limit = 20): LeaderboardEntry[] {
    const rankMap = this.buildRankMap();
    return Array.from(this.entries.values())
      .sort((a, b) => b.bestRound - a.bestRound || b.totalKills - a.totalKills)
      .slice(0, limit)
      .map((entry) => ({
        ...entry,
        leaderboardRank: rankMap.get(entry.gamertag.toLowerCase()),
      }));
  }

  public getTopByRank(limit = 100): LeaderboardEntry[] {
    return this.getSortedByRank()
      .slice(0, limit)
      .map((entry, idx) => ({
        ...entry,
        leaderboardRank: idx + 1,
      }));
  }
}
