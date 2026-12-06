# mypfp.me

> O seu perfil, do seu jeito. Um hub pessoal que reúne quem você é e tudo o que você usa em uma única página.

Página de bio com fundo em vídeo ou imagem, avatar, links sociais, status do Discord, player de música, badges, fontes e efeitos, tudo personalizável pelo painel.

## A ideia

O mypfp.me surgiu de um incômodo. Eu usava outro serviço que fazia a mesma coisa, mas várias funcionalidades eram pagas, e eu não queria pagar por elas.

Além disso, eu queria ter **controle total**: poder adicionar integrações com outros sistemas quando eu quisesse, sem depender de ninguém. Eu não queria só uma página de links, e sim um **hub do meu perfil**, um lugar central que conversa com as plataformas que eu uso e cresce junto comigo.

Foi daí que nasceu o **mypfp.me**.

## Acesso antecipado 🧪

O projeto começou para **uso pessoal**, mas decidi abrir o acesso para um número limitado de pessoas, que vão me ajudar a **encontrar bugs e testar as funções** enquanto ele evolui.

Se você quiser usar, vou ficar muito feliz! 💜

**Recompensa:** quem participar desta fase e ajudar a melhorar o projeto vai receber **badges especiais** exclusivas no perfil, como agradecimento.

Encontrou um bug ou tem uma ideia? Abra uma [issue](https://github.com/saykoouwy/public-profile-custom/issues).

## Tecnologias

Next.js, Tailwind CSS, Prisma (PostgreSQL) e Cloudflare R2 para os arquivos enviados.

## Rodando localmente

```bash
npm install
cp .env.example .env    # preencha as variáveis
npx prisma db push      # cria/atualiza as tabelas (rode de novo após mudanças no schema)
npx prisma db seed      # cria o usuário admin
npm run dev             # http://localhost:3000
```

Depois disso:

- `/` explica o que é o app
- `/login` entra no painel
- `/customize` é onde você personaliza o perfil
- `/<seu-usuário>` é o seu perfil público

Sem as variáveis `R2_*`, os uploads em desenvolvimento ficam salvos em `public/uploads/`.

Usernames são gravados em minúsculas e o login não diferencia maiúsculas. Nomes que colidem com rotas ou arquivos do site (`login`, `customize`, `api`, `uploads`, `logo.png`…) são recusados pelo seed, pelo cadastro e pela aba Admin (contas criadas manualmente só pela conta Ultra, no painel).

## Cargos e Premium

Cargo (quem administra) e Premium (quem tem os recursos extras) são coisas separadas.

| Cargo | Quem | O que pode na aba Admin |
| --- | --- | --- |
| **Ultra** | Só o criador do site (uma única conta) | Tudo: cadastrar e excluir contas, nomear/remover moderadores, dar/tirar Premium manual, banir e dar badges |
| **Moderador** | Escolhido pelo Ultra | Ver as contas, banir/desbanir e dar badges a **membros** (não mexe em outros moderadores nem no Ultra) |
| **Membro** | Toda conta nova | Nada (só a própria personalização) |

O que cada cargo pode fazer fica numa tabela só: `PERMISSIONS` em `src/lib/roles.ts`. O servidor confere essa tabela em toda ação.

**Premium** é uma concessão (`PremiumGrant`), não um cargo. Cada fonte é uma linha própria: manual (dada pelo Ultra, com prazo opcional), assinatura mensal e vitalício (Stripe). A conta é Premium enquanto tiver pelo menos uma ativa. A equipe (Ultra e moderadores) é sempre Premium; um moderador que perde o cargo continua Premium só se tiver uma concessão própria. Cancelar uma fonte não afeta as outras. No servidor, use `session.premium` (`src/lib/auth.ts`).

**Log de auditoria:** toda ação da equipe pede um motivo e grava quem fez, o cargo, o alvo, o quê, quando e por quê, na mesma transação da mudança. Ultra e moderadores veem o log na aba **Auditoria**, e ninguém consegue editar ou apagar pelo site.

O Ultra é dado uma única vez pelo terminal e fica preso ao id da conta (não ao nome de usuário):

```bash
npm run user:grant-ultra -- rubris
```

O painel nunca consegue atribuir Ultra, e a conta Ultra não pode ser rebaixada, banida nem excluída por ele.

### Migração de cargos (dezembro de 2026)

Um banco criado antes dessa mudança (com o antigo cargo `PREMIUM`) precisa desta migração **uma vez**. Quem era Premium vira membro com uma concessão Premium manual sem prazo, e ninguém perde nada:

```bash
npm run db:backup     # cópia de todas as tabelas em backups/ (fora do git)
npx prisma db execute --file prisma/sql/2026-12-03-privileges.sql --schema prisma/schema.prisma
npx prisma db push    # deve responder "already in sync"
```

O SQL roda numa transação: se falhar, nada muda.

## Produção

- **Rate limit compartilhado:** em hospedagem serverless (Vercel) cada instância tem a própria memória. Defina `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` (Upstash Redis / Vercel KV) para o limite de tentativas de login, de uploads e de visualizações valer entre todas as instâncias.
- **IP do visitante:** na Vercel e atrás da Cloudflare o IP vem de headers da própria plataforma. Atrás de um proxy reverso seu (Nginx, Caddy…) que sobrescreve `X-Forwarded-For`, defina `TRUST_PROXY=1`.
- **Uploads abandonados no R2:** os envios são limitados (30 a cada 10 min por perfil) e arquivos rejeitados no `commit` são apagados na hora. Não use uma regra de *Object lifecycle* por idade no bucket inteiro: as mídias válidas ficam nos mesmos prefixos (`avatar/`, `background/`…) e também seriam apagadas.
- **Sessões:** sair da conta encerra a sessão em todos os dispositivos.

## Scripts

| Comando             | O que faz                   |
| ------------------- | --------------------------- |
| `npm run dev`       | Servidor de desenvolvimento |
| `npm run build`     | Build de produção           |
| `npm test`          | Testes                      |
| `npm run typecheck` | Checagem de tipos           |
| `npm run db:backup` | Cópia do banco em `backups/` |
| `npm run lint`      | Lint                        |

## Licença

[PolyForm Noncommercial 1.0.0](LICENSE). Você pode usar, hospedar por conta própria (com o domínio que quiser) e modificar este projeto para **uso pessoal, sem fins comerciais**. Vender, cobrar pelo acesso ou oferecer como serviço pago **não é permitido** sem autorização do autor.
