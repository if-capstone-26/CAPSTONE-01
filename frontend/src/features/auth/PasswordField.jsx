import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import TextField from "../../components/common/TextField";

export default function PasswordField(props) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <TextField
      {...props}
      type={visible ? "text" : "password"}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
          aria-pressed={visible}
          disabled={props.disabled}
          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-bri-nusantara"
        >
          <Icon size={18} aria-hidden="true" />
        </button>
      }
    />
  );
}
