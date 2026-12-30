import { Clock, Download, EyeOff, Settings, Shield, Star } from 'lucide-react';
import type { DrawerSection } from '../../shared/types';

interface LeftRailProps {
  activeDrawer: DrawerSection | null;
  activeDownloadCount: number;
  onSelectDrawer: (section: DrawerSection) => void;
}

const TOP_ITEMS: Array<{
  id: DrawerSection;
  label: string;
  icon: typeof Star;
}> = [
  { id: 'bookmarks', label: 'Bookmarks', icon: Star },
  { id: 'history', label: 'History', icon: Clock },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'private', label: 'Private Mode', icon: EyeOff },
  { id: 'shield', label: 'Shield', icon: Shield },
];

export function LeftRail({
  activeDrawer,
  activeDownloadCount,
  onSelectDrawer,
}: LeftRailProps) {
  return (
    <aside className="left-rail" aria-label="Quick tools">
      <div className="rail-group">
        {TOP_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`rail-btn${activeDrawer === id ? ' active' : ''}`}
            onClick={() => onSelectDrawer(id)}
            title={
              id === 'downloads' && activeDownloadCount > 0
                ? `${label} (${activeDownloadCount} active)`
                : label
            }
            aria-label={label}
            aria-pressed={activeDrawer === id}
          >
            <Icon size={18} />
            {id === 'downloads' && activeDownloadCount > 0 && (
              <span className="rail-badge" aria-hidden="true">
                {activeDownloadCount > 9 ? '9+' : activeDownloadCount}
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="rail-group">
        <button
          type="button"
          className={`rail-btn${activeDrawer === 'settings' ? ' active' : ''}`}
          onClick={() => onSelectDrawer('settings')}
          title="Settings"
          aria-label="Settings"
          aria-pressed={activeDrawer === 'settings'}
        >
          <Settings size={18} />
        </button>
      </div>
    </aside>
  );
}
