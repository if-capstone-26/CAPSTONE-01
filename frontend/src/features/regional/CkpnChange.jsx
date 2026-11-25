import ChangeText from "../../components/common/ChangeText";
import { formatRupiah } from "../../utils/format";

export default function CkpnChange({ ckpn, className = "" }) {
  return (
    <ChangeText
      change={ckpn.change}
      label={formatRupiah(Math.abs(ckpn.change), { jtDigits: 1 })}
      suffix="vs tahun lalu"
      higherIsBetter={false}
      className={className}
    />
  );
}
