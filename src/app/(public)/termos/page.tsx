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
    <LegalPage eyebrow="Legal" title="Termos de Uso" updated="7 de dezembro de 2026">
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
          projeto pessoal, gratuito para usar, com recursos extras opcionais e pagos (o Premium, descrito na seção 7). O site é
          oferecido “como está”: recursos podem mudar, ser limitados ou removidos, e ele pode ficar fora do ar de vez em quando.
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

      <Section title="7. Premium e pagamentos">
        <p>
          O Premium libera recursos extras de personalização. Os benefícios atuais aparecem na aba Premium do painel e podem
          mudar com o tempo: alguns podem ser trocados por outros equivalentes, e novos podem ser adicionados.
        </p>
        <List>
          <li>
            <B>Planos:</B> Premium Mensal (assinatura, cobrada todo mês) e Premium Vitalício (pagamento único). Os preços são os
            mostrados na aba Premium no momento da compra.
          </li>
          <li>
            <B>Pagamento:</B> processado pela Stripe. Não vemos nem guardamos os dados do seu cartão. O mensal aceita cartão; o
            vitalício aceita cartão ou Pix.
          </li>
          <li>
            <B>Renovação automática:</B> o mensal é cobrado de novo a cada mês, no mesmo cartão, até você cancelar. Se a cobrança
            falhar, o Premium é suspenso após alguns dias e volta quando o pagamento for feito.
          </li>
          <li>
            <B>Cancelamento:</B> a qualquer momento, em “Gerenciar assinatura” na aba Premium, sem multa. O Premium continua até o
            fim do período já pago e não há cobrança seguinte.
          </li>
          <li>
            <B>Direito de arrependimento:</B> você pode desistir da compra em até 7 dias depois do pagamento (art. 49 do Código de
            Defesa do Consumidor) e recebe o valor de volta integralmente. Basta escrever para {mail} com o seu nome de usuário.
          </li>
          <li>
            <B>Outros reembolsos:</B> depois de 7 dias, os valores pagos não são devolvidos, salvo cobrança indevida, falha nossa
            ou quando a lei exigir. Cancelar o mensal encerra as próximas cobranças, mas não devolve o mês em andamento.
          </li>
          <li>
            <B>Vitalício:</B> vale enquanto o {BRAND_NAME} existir, sem mensalidade, e está ligado à sua conta (não pode ser
            transferido). Se você tinha o mensal, ele deixa de renovar automaticamente. Se o site for encerrado, avisaremos com
            pelo menos 30 dias de antecedência.
          </li>
          <li>
            <B>Reembolso e contestação:</B> se um pagamento for reembolsado ou contestado junto ao banco ou à operadora do cartão,
            o Premium daquele pagamento é retirado.
          </li>
          <li>
            <B>Violação dos termos:</B> contas suspensas ou banidas por violar estes termos perdem o Premium sem reembolso do
            período restante, salvo quando a lei exigir.
          </li>
        </List>
      </Section>

      <Section title="8. Limitação de responsabilidade">
        <p>
          Fazemos o possível para manter o site seguro e no ar, mas não garantimos que ele funcione sem interrupções ou erros. Na
          medida permitida pela lei, não nos responsabilizamos por perdas decorrentes do uso do site, pelo conteúdo publicado
          pelos usuários nem por sites externos linkados nos perfis. Guarde uma cópia dos arquivos importantes que você enviar.
        </p>
      </Section>

      <Section title="9. Mudanças nestes termos">
        <p>
          Podemos atualizar estes termos. A data no topo da página mostra a versão atual; continuar usando o site depois de uma
          mudança significa concordar com a nova versão.
        </p>
      </Section>

      <Section title="10. Lei aplicável e contato">
        <p>Estes termos seguem as leis do Brasil. Dúvidas: {mail}.</p>
      </Section>
    </LegalPage>
  );
}
