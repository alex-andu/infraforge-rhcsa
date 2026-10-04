/** Lab topology diagram: VMs attached to the lab network, with addresses and extra disks/NICs once provisioned. */
import type { InstanceNode, TopologyNode } from '../types.ts';

export function Topology({ nodes, live, network }: { nodes: TopologyNode[]; live?: InstanceNode[]; network: string }) {
  const W = 300; const rowH = 92; const top = 28;
  const H = top + nodes.length * rowH + 6;
  return (
    <div className="topo">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Topologia laboratorului">
        <text x={8} y={16} fontSize={10} fill="var(--muted)" style={{ letterSpacing: '0.08em' }}>REȚEA · {network.toUpperCase()}</text>
        <line x1={18} y1={top} x2={18} y2={H - 16} stroke="var(--accent)" strokeWidth={3} strokeLinecap="round" />
        {nodes.map((n, i) => {
          const y = top + i * rowH;
          const l = live?.find((x) => x.name === n.name);
          const disks = n.disks?.length ?? 0;
          return (
            <g key={n.name}>
              <line x1={18} y1={y + 34} x2={44} y2={y + 34} stroke="var(--accent)" strokeWidth={2} />
              <circle cx={18} cy={y + 34} r={4} fill="var(--accent)" />
              <rect x={44} y={y + 4} width={W - 50} height={rowH - 14} rx={8} fill="var(--surface-2)" stroke="var(--border-strong)" />
              <rect x={54} y={y + 16} width={22} height={18} rx={3} fill="none" stroke="var(--text-2)" strokeWidth={1.5} />
              <line x1={58} y1={y + 38} x2={72} y2={y + 38} stroke="var(--text-2)" strokeWidth={1.5} />
              <text x={86} y={y + 24} fontSize={13} fontWeight={700} fill="var(--text)">{n.name}</text>
              <text x={86} y={y + 39} fontSize={10.5} fill="var(--muted)">{n.role}{n.ssh === false ? ' · doar consolă serială' : ''}</text>
              <text x={56} y={y + 58} fontSize={11} fill={l?.ip ? 'var(--accent-2)' : 'var(--faint)'}>{l?.ip ?? 'adresa se alocă la pornire'}</text>
              <text x={56} y={y + 73} fontSize={10} fill="var(--muted)">
                {`${n.cpu ?? ''}${n.cpu ? ' vCPU · ' : ''}${n.nics} NIC${disks ? ` · ${disks === 1 ? '1 disc suplimentar' : `${disks} discuri suplimentare`} (${n.disks.map((d) => `${d.size_gib}G`).join(', ')})` : ''}`}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
