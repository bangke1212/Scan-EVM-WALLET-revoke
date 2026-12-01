"use client";

import { CHAINS } from "@/lib/chains";

interface ScanFormProps {
  address: string;
  onAddressChange: (value: string) => void;
  selectedChains: string[];
  onToggleChain: (id: string) => void;
  loading: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onExample: () => void;
}

export default function ScanForm({
  address,
  onAddressChange,
  selectedChains,
  onToggleChain,
  loading,
  onSubmit,
  onExample,
}: ScanFormProps) {
  return (
    <form onSubmit={onSubmit}>
      <label htmlFor="address">Address EVM</label>
      <div className="row">
        <input
          id="address"
          value={address}
          onChange={(e) => onAddressChange(e.target.value)}
          placeholder="0x..."
          spellCheck={false}
          autoComplete="off"
        />
        <button type="submit" disabled={loading}>
          {loading ? "Memindai..." : "Scan"}
        </button>
      </div>
      <div className="chain-picker">
        {CHAINS.map((c) => (
          <label key={c.id} className="chain-check">
            <input
              type="checkbox"
              checked={selectedChains.includes(c.id)}
              onChange={() => onToggleChain(c.id)}
            />
            {c.name}
          </label>
        ))}
      </div>
      <button type="button" className="link-button" onClick={onExample}>
        Coba contoh: address yang terdelegasi ke Uniswap di BSC
      </button>
    </form>
  );
}
