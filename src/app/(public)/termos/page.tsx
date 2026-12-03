import type { Metadata } from "next";
import Link from "next/link";
import { BRAND_NAME, SUPPORT_EMAIL } from "@/lib/brand";
import { B, LegalPage, List, Section } from "@/components/legal/LegalPage";

export const metadata: Metadata = {
  title: `Termos de Uso · ${BRAND_NAME}`,
  description: `Regras para usar o ${BRAND_NAME}.`,
};

const mail = (
  <a href={`mailto:${SUPPORT_EMAIL}`} className="text-white underline-offset-4 hover:underline">
    {SUPPORT_EMAIL}
  </a>
);

export default function TermsPage() {
  return (
    <LegalPage eyebrow="Legal" title="Termos de Uso" updated="2 de dezembro de 2026">
      <p>
        Ao criar uma conta ou usar o {BRAND_NAME}, você concorda com estes termos. Se não concordar, não use o site. O tratamento
        dos seus dados está descrito na{" "}
        <Link href="/privacidade" className="text-white underline-offset-4 hover:underline">
          Política de Privacidade
        </Link>
        .
      </p>

      <Section title="1. O serviço">
        <p>
          O {BRAND_NAME} permite criar uma página de perfil pública e personalizada em <B>{BRAND_NAME}/seu-usuário</B>. É um
          projeto pessoal, oferecido gratuitamente e “como está”: recursos podem mudar, ser limitados ou removidos, e o site pode
          ficar fora do ar de vez em quando.
        </p>
      </Section>

      <Section title="2. Sua conta">
        <List>
          <li>Você precisa ter pelo menos 13 anos para criar uma conta.</li>
          <li>Use um e-mail que seja seu: é para ele que vão os códigos de acesso e de recuperação.</li>
          <li>Você é responsável por manter a sua senha em segredo e por tudo o que acontece na sua conta.</li>
          <li>Não crie contas para burlar banimentos ou limites.</li>
        </List>
      </Section>

      <Section title="3. Nome de usuário">
        <p>
          O nome de usuário vira o endereço público do seu perfil. Não é permitido usar nomes que se passem por outra pessoa,
          marca ou organização, nem nomes ofensivos. Podemos alterar ou recuperar nomes que violem estes termos ou que causem
          confusão.
        </p>
      </Section>

      <Section title="4. Conteúdo">
        <p>
          Você continua dono do que publica no seu perfil e é o responsável por ele. Ao publicar, você nos autoriza a guardar e
          exibir esse conteúdo publicamente, apenas para fazer o site funcionar. Não é permitido publicar:
        </p>
        <List>
          <li>Conteúdo ilegal, de ódio, assédio, ameaça ou que incentive violência.</li>
          <li>Conteúdo sexual explícito ou qualquer conteúdo sexual envolvendo menores.</li>
          <li>Material que você não tem direito de usar (músicas, imagens ou vídeos protegidos por direitos autorais).</li>
          <li>Golpes, phishing, malware ou links enganosos.</li>
          <li>Dados pessoais de outras pessoas sem autorização.</li>
          <li>Conteúdo que se passe por outra pessoa ou organização.</li>
        </List>
      </Section>

      <Section title="5. Uso proibido">
        <List>
          <li>Tentar acessar contas de outras pessoas ou burlar a segurança do site.</li>
          <li>Usar robôs para criar contas, inflar visualizações ou sobrecarregar o site.</li>
          <li>Usar o site para enviar spam.</li>
        </List>
      </Section>

      <Section title="6. Suspensão e exclusão">
        <p>
          Podemos remover conteúdo, suspender ou banir contas que violem estes termos, com ou sem aviso prévio. Você pode pedir a
          exclusão da sua conta a qualquer momento pelo e-mail {mail}.
        </p>
      </Section>

      <Section title="7. Limitação de responsabilidade">
        <p>
          Fazemos o possível para manter o site seguro e no ar, mas não garantimos que ele funcione sem interrupções ou erros. Na
          medida permitida pela lei, não nos responsabilizamos por perdas decorrentes do uso do site, pelo conteúdo publicado
          pelos usuários nem por sites externos linkados nos perfis. Guarde uma cópia dos arquivos importantes que você enviar.
        </p>
      </Section>

      <Section title="8. Mudanças nestes termos">
        <p>
          Podemos atualizar estes termos. A data no topo da página mostra a versão atual; continuar usando o site depois de uma
          mudança significa concordar com a nova versão.
        </p>
      </Section>

      <Section title="9. Lei aplicável e contato">
        <p>Estes termos seguem as leis do Brasil. Dúvidas: {mail}.</p>
      </Section>
    </LegalPage>
  );
}
