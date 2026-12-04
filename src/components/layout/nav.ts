import {
  CalendarDays,
  Clock,
  LayoutDashboard,
  ListOrdered,
  Scissors,
  Settings,
  Smartphone,
  Users,
  Contact,
  Palette,
} from "lucide-react";

export const appNav = [
  { to: "/app", label: "Início", icon: LayoutDashboard },
  { to: "/app/agenda", label: "Agenda", icon: CalendarDays },
  { to: "/app/horarios", label: "Horários e bloqueios", icon: Clock },
  { to: "/app/fila", label: "Fila", icon: ListOrdered },
  { to: "/app/clientes", label: "Clientes", icon: Contact },
  { to: "/app/profissionais", label: "Profissionais", icon: Users },
  { to: "/app/servicos", label: "Serviços", icon: Scissors },
  { to: "/app/aplicativos", label: "Aplicativos", icon: Smartphone },
  { to: "/app/marca", label: "Marca e experiência", icon: Palette },
  { to: "/app/configuracoes", label: "Configurações", icon: Settings },
] as const;
