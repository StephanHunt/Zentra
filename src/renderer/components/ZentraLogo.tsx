import zentraIconUrl from '../assets/zentra-icon.png';

interface ZentraLogoProps {
  size?: number;
}

export function ZentraLogo({ size = 20 }: ZentraLogoProps) {
  const radius = size >= 48 ? 14 : 4;
  return (
    <img
      src={zentraIconUrl}
      width={size}
      height={size}
      alt="Zentra"
      draggable={false}
      style={{
        display: 'block',
        borderRadius: `${radius}px`,
        objectFit: 'contain',
      }}
    />
  );
}
