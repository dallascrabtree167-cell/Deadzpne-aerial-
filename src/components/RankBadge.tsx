import React from 'react';
import { Crown, Star } from 'lucide-react';
import { getRankInfo } from '../shared/gameTypes';

interface RankBadgeProps {
  points: number | undefined;
  leaderboardRank?: number;
  showTierName?: boolean;
  compact?: boolean;
}

export const RankBadge: React.FC<RankBadgeProps> = ({
  points,
  leaderboardRank,
  showTierName = false,
  compact = false,
}) => {
  const rank = getRankInfo(points, leaderboardRank);

  return (
    <span
      className={`inline-flex items-center gap-1 rounded border font-mono-tabular font-bold leading-none ${
        rank.isDictator ? 'border-[#FF6B4A]/90' : 'border-[#544432]/80'
      } ${compact ? 'px-1 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-[11px]'}`}
      style={{
        backgroundColor: rank.badgeBg,
        color: rank.starColor,
      }}
      title={`${rank.tierName} (${rank.points} Trophies)`}
    >
      {rank.isDictator ? (
        <Crown
          className={compact ? 'h-2.5 w-2.5 shrink-0' : 'h-3 w-3 shrink-0'}
          fill={rank.starColor}
          color={rank.starColor}
        />
      ) : (
        <Star
          className={compact ? 'h-2.5 w-2.5 shrink-0' : 'h-3 w-3 shrink-0'}
          fill={rank.starColor}
          color={rank.starColor}
        />
      )}
      {!showTierName && <span>{rank.shortTag}</span>}
      {showTierName && (
        <span className="font-display text-[10px] tracking-wider uppercase text-[#F2E8D5]">
          {rank.tierName}
        </span>
      )}
    </span>
  );
};
