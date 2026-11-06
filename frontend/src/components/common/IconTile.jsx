export default function IconTile({ icon: Icon }) {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bri-mentari text-bri-navy">
      <Icon size={18} aria-hidden="true" />
    </span>
  );
}
