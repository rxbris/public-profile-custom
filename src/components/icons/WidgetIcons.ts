import { Joystick, MessagesSquare, Music2, Star, Trophy } from "lucide-react";

/**
 * Ícones dos blocos do perfil (jogos favoritos, mural, player, conquistas), usados no perfil público,
 * no painel (abas, editor de layout, planos) e nos estados vazios. Trocar aqui troca em todo lugar.
 * O controle (Gamepad2) fica só para a atividade "Jogando" do Discord, para os dois não se confundirem.
 */
export const GamesIcon = Joystick;
export const CommentsIcon = MessagesSquare;
export const PlayerIcon = Music2;
export const StatsIcon = Trophy;

/** Símbolo do Premium (abas, cadeados, convites, selo do cargo). O badge "Apoiador" tem ícone próprio. */
export const PremiumIcon = Star;
