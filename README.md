# Conti di casa — messa online (circa 20 minuti)

Servono due account gratuiti: **Supabase** (dati e login) e **GitHub** (il sito). Attiva la verifica in due passaggi (2FA) su entrambi.

## 1. Supabase
1. supabase.com > New project. Scegli una password robusta per il database (salvala) e la regione Europa (Frankfurt).
2. **SQL Editor** > New query: apri `supabase.sql`, cambia le due email, incolla tutto, Run.
3. **Authentication > Users > Add user > Create new user**: una per te e una per Elisa (email e password a vostra scelta, spunta *Auto Confirm User*).
4. **Authentication > Sign In / Providers > Email**: disattiva **Allow new users to sign up** (nessun altro potrà registrarsi).
5. **Project Settings > API**: copia *Project URL* e la chiave *anon public* (NON la service_role).

## 2. GitHub
1. github.com > New repository, nome `conti-di-casa`, **Public** (dentro c'è solo codice, nessun dato).
2. Add file > Upload files: carica TUTTO il contenuto di questa cartella (comprese `.github` e `.nojekyll`).
3. Apri `config.js` nel repository, modifica (matita) e incolla URL e chiave anon dentro le virgolette. Commit.
4. **Settings > Pages**: Source = *Deploy from a branch*, Branch = `main`, cartella `/ (root)`. Save. Dopo 1-2 minuti il sito è su `https://TUO-NOME.github.io/conti-di-casa/`.
5. **Settings > Secrets and variables > Actions > New repository secret**: crea `SUPABASE_URL` e `SUPABASE_ANON_KEY` con gli stessi due valori. Poi **Actions > keepalive > Run workflow** per provare: se è verde, il database resta sveglio da solo.

## 3. Sul telefono (tuo e di Elisa)
Apri il link, fai il login, poi:
- **iPhone (Safari):** Condividi > Aggiungi alla schermata Home.
- **Android (Chrome):** menu ⋮ > Installa app / Aggiungi a schermata Home.

## Uso
- Ognuno carica il proprio estratto da **Carica i file**. Lo screenshot di Splitwise si legge da lì (controlla le righe prima di salvare).
- Le modifiche dell'altro arrivano quando apri l'app, quando torni sull'app o toccando il tasto ⟳ in alto.
- **Altro > Scarica backup**: fallo ogni tanto, è il tuo piano B.

## Sicurezza
- Mai mettere la chiave `service_role` nel sito o su GitHub.
- Non condividere il link di login con altri: senza le vostre due email non si entra, ma meno persone lo vedono meglio è.
- Se perdi il telefono: Supabase > Authentication > Users > cambia la password, e da Sessions esci da tutti i dispositivi.
