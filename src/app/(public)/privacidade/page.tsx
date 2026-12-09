import type { Metadata } from "next";
import { BRAND_NAME, SUPPORT_EMAIL } from "@/lib/brand";
import { B, LegalPage, List, Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: `Política de Privacidade · ${BRAND_NAME}`,
  description: `Quais dados o ${BRAND_NAME} guarda, para que servem e como pedir a exclusão.`,
};

const mail = (
  <a href={`mailto:${SUPPORT_EMAIL}`} className="text-white underline-offset-4 hover:underline">
    {SUPPORT_EMAIL}
  </a>
);

export default function PrivacyPage() {
  return (
    <LegalPage eyebrow="Legal" title="Política de Privacidade" updated="8 de dezembro de 2026">
      <p>
        O {BRAND_NAME} é um projeto pessoal para criar uma página de perfil personalizada. Esta política explica, em linguagem
        simples, quais dados guardamos, por que guardamos e o que você pode fazer com eles, de acordo com a Lei Geral de Proteção
        de Dados (LGPD, Lei nº 13.709/2018).
      </p>

      <Section title="1. Dados que guardamos">
        <List>
          <li>
            <B>Dados da conta:</B> nome de usuário, e-mail e senha. A senha nunca é guardada em texto: só um hash (bcrypt), que
            não permite recuperar a senha original.
          </li>
          <li>
            <B>Login com Google:</B> se você usar essa opção, recebemos do Google apenas o seu e-mail, o seu nome e um
            identificador da conta Google. Não temos acesso à sua senha do Google nem a outros dados dela.
          </li>
          <li>
            <B>Conteúdo do perfil:</B> tudo o que você coloca no seu perfil (nome de exibição, bio, localização, imagens, vídeos,
            músicas, links e ID do Discord). Esse conteúdo é <B>público</B>: qualquer pessoa com o link do seu perfil consegue ver.
          </li>
          <li>
            <B>Segurança:</B> códigos de verificação enviados por e-mail (guardados só de forma criptografada e apagados depois
            de expirar), os dispositivos que você marcar como confiáveis e, temporariamente, um resumo criptografado (hash) do
            endereço IP para limitar tentativas de login e evitar abusos.
          </li>
          <li>
            <B>Pagamentos (Premium):</B> o plano, as datas de início e fim e os identificadores da compra na Stripe. Os dados do
            cartão e do Pix ficam só com a Stripe: nunca passam pelo nosso servidor.
          </li>
          <li>
            <B>Visualizações:</B> contamos quantas vezes cada perfil foi visto. Para não contar a mesma pessoa várias vezes,
            usamos um cookie e um hash do IP, que não identificam quem visitou.
          </li>
          <li>
            <B>Estatísticas de visitas:</B> para cada visita contada e cada clique nos links de um perfil, guardamos o tipo de
            aparelho (computador, celular ou tablet) e a data. Se você visitar um perfil estando logado, a sua conta fica
            registrada na visita, e o dono do perfil, se for Premium, vê o seu nome de usuário na lista de quem visitou. Sem
            estar logado, a visita entra só nos totais, sem identificar ninguém. Cliques nos links nunca guardam quem clicou.
          </li>
        </List>
      </Section>

      <Section title="2. Para que usamos">
        <List>
          <li>Criar e manter a sua conta e exibir o seu perfil.</li>
          <li>
            Enviar códigos de verificação (cadastro, login, troca de senha, de e-mail e de nome de usuário, recuperação de senha) e avisos de segurança.
          </li>
          <li>Proteger as contas contra acessos indevidos, spam e abusos.</li>
          <li>Processar os pagamentos do Premium e liberar os recursos pagos.</li>
          <li>Mostrar ao dono de cada perfil as estatísticas de visitas do próprio perfil.</li>
        </List>
        <p>Não vendemos, alugamos nem compartilhamos seus dados para publicidade. Não enviamos e-mails de marketing.</p>
      </Section>

      <Section title="3. Serviços de terceiros">
        <p>Para funcionar, o site usa alguns serviços que processam dados em nosso nome:</p>
        <List>
          <li>
            <B>Vercel</B>: hospedagem do site.
          </li>
          <li>
            <B>Neon</B>: banco de dados.
          </li>
          <li>
            <B>Cloudflare R2</B>: armazenamento das imagens, vídeos e músicas enviados.
          </li>
          <li>
            <B>Resend</B>: envio dos e-mails com os códigos de verificação.
          </li>
          <li>
            <B>Stripe</B>: processamento dos pagamentos do Premium (cartão e Pix), apenas para quem compra.
          </li>
          <li>
            <B>Google</B>: apenas quando você escolhe “Continuar com Google”.
          </li>
          <li>
            <B>Lanyard</B>: apenas se você ativar o status do Discord no perfil, para mostrar a sua atividade pública do Discord.
          </li>
        </List>
        <p>Alguns desses serviços ficam fora do Brasil, então os dados podem ser processados em outros países.</p>
      </Section>

      <Section title="4. Cookies">
        <p>Usamos apenas cookies necessários para o site funcionar. Não usamos cookies de publicidade nem de rastreamento.</p>
        <List>
          <li>
            <B>Sessão</B>: mantém você logado (até 7 dias).
          </li>
          <li>
            <B>Dispositivo confiável</B>: só se você marcar “Confiar neste dispositivo” (30 dias).
          </li>
          <li>
            <B>Login com Google</B>: cookies temporários de até 15 minutos durante o login.
          </li>
          <li>
            <B>Visualização</B>: evita contar a mesma visita duas vezes (24 horas).
          </li>
        </List>
      </Section>

      <Section title="5. Por quanto tempo guardamos">
        <p>
          Os dados da conta e do perfil ficam guardados enquanto a conta existir. Códigos de verificação expiram em 10 minutos e
          são apagados em seguida; dispositivos confiáveis expiram em 30 dias; as estatísticas de visitas e cliques são apagadas
          depois de 90 dias. Quando a conta é excluída, o perfil e os arquivos
          enviados são apagados.
        </p>
      </Section>

      <Section title="6. Seus direitos">
        <p>
          Pela LGPD você pode pedir para ver, corrigir ou apagar os seus dados, além de tirar dúvidas sobre como eles são usados.
          Boa parte você mesmo altera pelo painel (perfil, e-mail e senha). Para pedir a exclusão da conta ou exercer qualquer
          outro direito, escreva para {mail} a partir do e-mail da conta.
        </p>
      </Section>

      <Section title="7. Segurança">
        <p>
          Usamos conexão criptografada (HTTPS), senhas com hash, códigos de verificação por e-mail e limites de tentativas. Nenhum
          sistema é 100% seguro: se suspeitar de acesso indevido à sua conta, troque a senha e fale com a gente.
        </p>
      </Section>

      <Section title="8. Idade mínima">
        <p>
          O {BRAND_NAME} não é destinado a menores de 13 anos. Entre 13 e 18 anos, use o site com o conhecimento dos seus pais ou
          responsáveis.
        </p>
      </Section>

      <Section title="9. Mudanças nesta política">
        <p>Se esta política mudar, a data no topo da página será atualizada. Mudanças importantes também serão avisadas no site.</p>
      </Section>

      <Section title="10. Contato">
        <p>Dúvidas sobre privacidade: {mail}.</p>
      </Section>
    </LegalPage>
  );
}
