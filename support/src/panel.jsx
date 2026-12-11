import { data, PEOPLE, PERSON_COLOR, STEP_NAME, ticketByNumber, tickets } from './model.js';

const Rich = ({ text }) => String(text ?? '').split('`').map((part, i) => (i % 2 ? <code key={i}>{part}</code> : part));

const longDate = (s) => (s ? new Date(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '');

const STATUS = {
  main: ['p-main', 'Fusionné sur main'],
  pr: ['p-pr', 'En PR, pas encore sur main'],
  todo: ['p-todo', 'Pas encore traité'],
};

function Ticket({ t, onOpen }) {
  const c = t.carnet;
  const [cls, label] = STATUS[t.statut];
  const meta = [`#${t.n}`, STEP_NAME[t.etape], t.gravite && `gravité ${t.gravite.toLowerCase()}`, t.moscow, t.taille].filter(Boolean).join(' · ');
  return (
    <>
      <p className="kick">{meta}</p>
      <h2><Rich text={t.titre} /></h2>
      <span className={`pill ${cls}`}>{t.statut === 'pr' && t.pr ? `En PR #${t.pr.n}, pas encore sur main` : label}</span>
      <dl>
        {t.constat && (<div><dt>Constat</dt><dd><Rich text={t.constat} /></dd></div>)}
        {t.reproduction && (<div><dt>Reproduction, avant correction</dt><dd><Rich text={t.reproduction} /></dd></div>)}
        <div>
          <dt>Fait par</dt>
          <dd>{t.qui || "personne pour l'instant"}{t.relecteurs.length > 0 && `, relu par ${t.relecteurs.join(' et ')}`}</dd>
        </div>
        {t.pr && (
          <div>
            <dt>Pull request</dt>
            <dd>
              #{t.pr.n} <Rich text={t.pr.titre} />
              <br />
              <span className="kick">
                +{t.pr.plus} −{t.pr.moins} lignes, ouverte le {longDate(t.pr.creee)}
                {t.pr.fusionnee && `, fusionnée le ${longDate(t.pr.fusionnee)}`}
                {t.pr.base !== 'main' && <>, empilée sur <code>{t.pr.base}</code></>}
              </span>
            </dd>
          </div>
        )}
      </dl>
      <div className={`box${c && c.erreurIA ? ' slip' : ''}`}>
        <h3>Carnet de bord IA{c && c.erreurIA && " : erreur de l'IA relevée"}</h3>
        {c ? (
          <>
            <p className="kick">{c.outil}</p>
            <p><b>Demande :</b> <Rich text={c.demande} /></p>
            <p><b>Verdict :</b> <Rich text={c.verdict} /></p>
            <p className="kick">Temps : {c.temps}</p>
          </>
        ) : (
          <p className="kick">Pas encore de ligne pour ce ticket.</p>
        )}
      </div>
      {t.dependances.length > 0 && (
        <p>
          <b>Dépend de</b>
          <br />
          {t.dependances.map((d) => (
            <button key={d} className="chip" type="button" onClick={() => onOpen(d)}>
              #{d} {ticketByNumber.get(d)?.titre}
            </button>
          ))}
        </p>
      )}
      <div className="links">
        <a href={`${data.depot}/issues/${t.n}`} target="_blank" rel="noreferrer">Issue #{t.n}</a>
        {t.pr && <a href={`${data.depot}/pull/${t.pr.n}`} target="_blank" rel="noreferrer">PR #{t.pr.n}</a>}
      </div>
    </>
  );
}

function Legacy() {
  const first = data.legacy[0];
  const last = data.legacy[data.legacy.length - 1];
  return (
    <>
      <p className="kick">Le dépôt reçu</p>
      <h2>{data.legacy.length} commits entre {first.date.slice(0, 4)} et {last.date.slice(0, 4)}, puis 17 ans de silence</h2>
      <p>L'historique est gardé tel quel, comme l'exige l'énoncé. Le travail de 2026 s'ajoute par-dessus, commit après commit.</p>
      <ul className="legacy">
        {data.legacy.map((c) => (
          <li key={c.hash}>
            <span>{c.date}</span>
            <span><b>{c.auteur}</b> : {c.message}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Bilan({ onOpen }) {
  const slips = data.carnet.filter((r) => r.erreurIA);
  return (
    <>
      <p className="kick">2026</p>
      <h2>Avant, après</h2>
      <table>
        <thead><tr><th>Mesure</th><th>Avant</th><th>Après</th></tr></thead>
        <tbody>
          {data.measures.map((m) => (
            <tr key={m.mesure}><td><Rich text={m.mesure} /></td><td className="av">{m.avant}</td><td className="ap">{m.apres}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="kick">Chiffres « après » du brouillon de rapport (#60), à remplacer par la mesure finale sur main (#59).</p>
      <h2>L'équipe</h2>
      <div className="team">
        {PEOPLE.map((p) => {
          const mine = tickets.filter((t) => t.qui === p);
          const k = (s) => mine.filter((t) => t.statut === s).length;
          return (
            <div key={p} className="member">
              <i style={{ background: PERSON_COLOR[p] }} />
              <b>{p}</b>
              <span>{mine.length} tickets : {k('main')} sur main, {k('pr')} en PR, {k('todo')} à faire. {data.reviews[p] || 0} PR des autres relues.</span>
            </div>
          );
        })}
      </div>
      <h2>Là où l'IA s'est trompée</h2>
      {slips.map((r) => {
        const num = Number((r.cle.match(/^#(\d+)$/) || [])[1]);
        const t = ticketByNumber.get(num);
        return (
          <button key={r.cle} type="button" className="slipcard" disabled={!t} onClick={() => t && onOpen(num)}>
            <b>{r.cle}{t && ` ${t.titre}`}</b>
            <span><Rich text={r.verdict} /></span>
          </button>
        );
      })}
    </>
  );
}

export function Panel({ panel, onClose, onOpen }) {
  const t = panel && panel.type === 'ticket' ? ticketByNumber.get(panel.n) : null;
  return (
    <aside className={`panel${panel ? ' open' : ''}`} aria-hidden={!panel} aria-label="Détail">
      {panel && (
        <>
          <button className="btn close" type="button" onClick={onClose}>Fermer</button>
          {t && <Ticket t={t} onOpen={onOpen} />}
          {panel.type === 'legacy' && <Legacy />}
          {panel.type === 'bilan' && <Bilan onOpen={onOpen} />}
        </>
      )}
    </aside>
  );
}
