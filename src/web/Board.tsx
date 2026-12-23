import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { weekDate } from '../shared/week';
import {
  fetchBoard,
  saveCheckIn,
  saveCommitment,
  saveCommitmentOutcome,
  type BoardData,
  type BoardRow,
} from './api';
import { Check } from 'lucide-react';
import { FaceStack } from './Face';
import { useT, type Key, type T } from './i18n';
import { Button } from './ui/Button';
import { cn } from './ui/cn';
import { FIELD } from './ui/field';
import { TabPanel, Tabs } from './ui/Tabs';

const RATING: Key[] = [
  'b.rating_1',
  'b.rating_1',
  'b.rating_2',
  'b.rating_3',
  'b.rating_4',
  'b.rating_5',
];

function ratingWord(t: T, rating: number): string {
  return t(RATING[rating] ?? 'b.rating_3');
}

function outcomeWord(t: T, outcome: 'pending' | 'done' | 'missed'): string {
  return t(outcome === 'done' ? 'b.kept' : outcome === 'missed' ? 'b.missed' : 'b.trying');
}

/**
 * The week, in public. Nobody is left out — a board that only shows the dads
 * who turned up is a board that flatters — but the men with nothing down yet
 * share one line rather than each getting a row that says nothing.
 */
export function Board({
  onChanged,
}: {
  onChanged?: () => void;
} = {}) {
  const { t, lang } = useT();
  const [data, setData] = useState<BoardData | null | 'loading'>('loading');
  const [tab, setTab] = useState<'now' | 'before'>('now');
  const reload = useCallback(() => {
    fetchBoard()
      .then((d) => {
        setData(d);
        // The menu's mark is about this dad's week, which may have just changed.
        onChanged?.();
      })
      // A failed RE-read keeps the board he is looking at, form and all.
      .catch(() => setData((d) => (d === 'loading' ? null : d)));
  }, [onChanged]);

  useEffect(reload, [reload]);

  if (data === 'loading') return <p className="text-muted">{t('b.loading')}</p>;
  if (!data) return <p className="text-muted">{t('b.failed')}</p>;

  const [thisWeek, ...before] = data.weeks;
  const mine = thisWeek?.rows.find((r) => r.memberId === data.you) ?? null;
  // A week nobody filled in is not a week worth printing: four 'nothing from
  // anyone' headings is a scroll through an empty diary.
  const filled = before.filter((w) => w.rows.some((r) => r.checkIn ?? r.commitment));

  return (
    <div data-testid="board" className="grid gap-4">
      {/* What this is, in one line, because "The week" on its own was a title
          a dad had to work out. */}
      <p className="m-0 text-[1.0625rem] text-muted">{t('b.intro')}</p>

      {/* This week is the sheet; the weeks behind it are a tab, so the thing
          he came to do is on the screen and the diary is one tap away. */}
      <Tabs
        value={tab}
        onChange={(v) => setTab(v === 'before' ? 'before' : 'now')}
        label={t('b.title')}
        tabs={[
          { value: 'now', label: t('b.this_week'), testId: 'board-tab-now' },
          { value: 'before', label: t('b.before'), testId: 'board-tab-before' },
        ]}
      >
        <TabPanel value="now" className="grid gap-5">
          {data.pending ? <HowDidItGo pending={data.pending} onSaved={reload} /> : null}

          {/* No heading over the form: the line above and the question in it
              say whose week this is. */}
          <YourWeek row={mine} onSaved={reload} />

          {/* Your own row stays in the list, not just in the editor above it:
              the whole feature is group-visible by design, and you should be
              able to read your week in the same words everyone else reads it. */}
          {/* Nothing to read until somebody has posted: a list of "nothing
              yet" with HIS name in it, under a form he is looking at, was a
              roll call. */}
          {thisWeek?.rows.some((r) => r.checkIn ?? r.commitment) ? (
            <section>
              <h2 className="mb-1 text-[1.0625rem] font-semibold text-muted">{t('b.everyone')}</h2>
              <WeekRows rows={thisWeek.rows} you={data.you} />
            </section>
          ) : null}
        </TabPanel>

        <TabPanel value="before" className="grid gap-6">
          {filled.length === 0 ? (
            <p className="m-0 text-[1.0625rem] text-muted">{t('b.no_before')}</p>
          ) : (
            filled.map((w) => {
              const kept = w.rows.filter((r) => r.commitment?.outcome === 'done').length;
              const promised = w.rows.filter((r) => r.commitment).length;
              return (
                <section key={w.week}>
                  {/* The follow-through number is the whole point of the week
                      behind you, so it stays — as words, not a badge. */}
                  <h2 className="mb-1 text-[1.0625rem] font-semibold text-muted">
                    {t('b.week_of', { date: weekDate(w.week, lang) })}
                    {promised > 0 ? ` · ${t('b.kept_count', { kept, total: promised })}` : ''}
                  </h2>
                  <WeekRows rows={w.rows} you={data.you} />
                </section>
              );
            })
          )}
        </TabPanel>
      </Tabs>
    </div>
  );
}

/**
 * A week's rows, and one line for everybody who has not filled it in.
 *
 * Nobody is hidden — a board that only shows the dads who turned up is a board
 * that flatters — but a row each for five men with nothing to say is five rows
 * of the same three words. The names are the honesty; the rows were furniture.
 */
function WeekRows({ rows, you, className }: { rows: BoardRow[]; you: string; className?: string }) {
  const { t } = useT();
  const said = rows.filter((r) => r.checkIn ?? r.commitment);
  const quiet = rows.filter((r) => !r.checkIn && !r.commitment);
  return (
    <ul className={cn('m-0 list-none border-t border-line p-0', className)}>
      {said.map((row) => (
        <BoardEntry key={row.memberId} row={row} isYou={row.memberId === you} />
      ))}
      {quiet.length > 0 && said.length > 0 ? (
        // Their faces, not a list of names: the line used to grow a name per
        // dad and wrapped past the bottom of a small phone in a room of more
        // than five. The stack stops at five and says "+n"; every name is
        // still read out, which is also what a test reads.
        <li
          className="flex items-center gap-3 border-b border-line py-3 text-[1.0625rem] text-muted"
          data-testid="board-waiting"
        >
          <FaceStack
            people={quiet.map((r) => ({
              memberId: r.memberId,
            }))}
            size={28}
            ring="var(--bg)"
          />
          <span aria-hidden="true">{t('b.waiting_short')}</span>
          <span className="sr-only">
            {t('b.waiting', {
              names: quiet
                .map((r) => r.name + (r.memberId === you ? t('here.you') : ''))
                .join(', '),
            })}
          </span>
        </li>
      ) : null}
    </ul>
  );
}

/** One dad's week, read-only. */
function BoardEntry({ row, isYou = false }: { row: BoardRow; isYou?: boolean }) {
  const { t } = useT();
  return (
    <li
      className="grid grid-cols-[7rem_1fr] gap-2 border-b border-line py-3 max-[32rem]:grid-cols-1 max-[32rem]:gap-0"
      data-testid="board-row"
    >
      <span className="text-[1.0625rem] font-semibold">
        {row.name}
        {isYou ? t('here.you') : ''}
      </span>
      <span className="grid gap-0.5">
        {row.checkIn ? (
          <span className="text-[1.0625rem]" data-testid="board-rating">
            <strong>{row.checkIn.rating}/5</strong> {ratingWord(t, row.checkIn.rating)}
            {row.checkIn.note ? ` — ${row.checkIn.note}` : ''}
          </span>
        ) : null}
        {row.commitment ? (
          <span
            className={cn(
              'text-[1.0625rem]',
              row.commitment.outcome === 'done' && 'text-accent',
              row.commitment.outcome === 'missed' && 'text-muted line-through',
              row.commitment.outcome === 'pending' && 'text-muted',
            )}
          >
            {outcomeWord(t, row.commitment.outcome)}: {row.commitment.body}
            {row.commitment.reflection ? ` — ${row.commitment.reflection}` : ''}
          </span>
        ) : null}
      </span>
    </li>
  );
}

/**
 * Your own week: the number, the line, the thing to try — and one Save.
 *
 * It sends only what actually changed. Re-sending a commitment that has not
 * been edited would reset its outcome, because a new promise has not been kept
 * yet; a dad correcting a typo in his note must not quietly un-keep it. So the
 * form remembers a commitment that saved, rather than trusting the re-read to
 * come back and say so.
 */
function YourWeek({ row, onSaved }: { row: BoardRow | null; onSaved: () => void }) {
  const { t } = useT();
  const savedRating = row?.checkIn?.rating ?? 0;
  const savedNote = row?.checkIn?.note ?? '';

  const [rating, setRating] = useState(savedRating);
  const [note, setNote] = useState(savedNote);
  const [savedCommitment, setSavedCommitment] = useState(row?.commitment?.body ?? '');
  const [commitment, setCommitment] = useState(savedCommitment);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setRating(row?.checkIn?.rating ?? 0);
    setNote(row?.checkIn?.note ?? '');
    setCommitment(row?.commitment?.body ?? '');
    setSavedCommitment(row?.commitment?.body ?? '');
  }, [row]);

  const checkInChanged = rating > 0 && (rating !== savedRating || note.trim() !== savedNote.trim());
  const commitmentChanged =
    commitment.trim() !== '' && commitment.trim() !== savedCommitment.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!checkInChanged && !commitmentChanged) return;
    setBusy(true);
    setFailed(false);
    try {
      if (checkInChanged) await saveCheckIn(rating, note);
      if (commitmentChanged) {
        await saveCommitment(commitment);
        setSavedCommitment(commitment);
      }
      onSaved();
    } catch {
      // No re-read: a new row would put the saved week over what he typed.
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-3" data-testid="your-week" onSubmit={submit}>
      <fieldset className="m-0 grid gap-1.5 border-0 p-0">
        <legend className="mb-1.5 text-base text-muted">{t('b.how_was')}</legend>
        {/*
         * One control, like home's three answers: five segments on one
         * track, the chosen one filled. Five loose boxes read as five
         * separate things to press rather than one scale.
         *
         * Which end is which is on the screen, under the two ends, and in
         * every segment's accessible name. Five bare numbers do not say
         * whether 1 is a good week or a bad one, and a screen reader was once
         * told something a sighted dad had to guess.
         */}
        <div className="grid grid-cols-5 gap-1 rounded-[var(--radius-control)] border border-edge bg-paper p-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className={cn(
                // 44px tall, and a fifth of the width each: the easiest thing
                // on this sheet to miss with a thumb when it is small.
                'relative grid h-11 cursor-pointer place-items-center rounded-[calc(var(--radius-control)-0.25rem)] text-lg tabular-nums',
                'transition-colors duration-150',
                rating === n ? 'bg-accent text-on-accent' : 'text-muted hover:text-accent',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
              )}
            >
              {/* Transparent and filling the label: the input IS the hit area.
                  A 0x0 input has no bounding box, which costs it its own click
                  target and makes it invisible to anything driving the page. */}
              <input
                type="radio"
                name="rating"
                value={n}
                checked={rating === n}
                onChange={() => setRating(n)}
                className="absolute inset-0 m-0 cursor-pointer opacity-0"
              />
              <span aria-hidden="true">{n}</span>
              <span className="sr-only">
                {n} — {ratingWord(t, n)}
              </span>
            </label>
          ))}
        </div>
        <span className="flex justify-between px-1 text-sm text-muted" aria-hidden="true">
          <span>{ratingWord(t, 1)}</span>
          <span>{ratingWord(t, 5)}</span>
        </span>
      </fieldset>

      {/* A visible label, like the field below it. A placeholder is not a
          label: it goes the moment he types, it is the first thing a low
          vision setting drops, and the two fields on this form were using
          two different rules. */}
      <div className="grid gap-1.5">
        <label htmlFor="note" className="text-base text-muted">
          {t('b.note_label')}
        </label>
        <input
          id="note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t('b.note_placeholder')}
          maxLength={280}
          className={FIELD}
        />
      </div>

      <div className="grid gap-1.5">
        <label htmlFor="commitment" className="text-base text-muted">
          {t('b.commit_label')}
        </label>
        {/* Save beside the last field rather than under it, the way Add sits
            beside a question: one row fewer, and the whole form fits a 667px
            phone above the list of everyone's week. */}
        <div className="flex gap-2">
          <input
            id="commitment"
            value={commitment}
            onChange={(e) => setCommitment(e.target.value)}
            placeholder={t('b.commit_placeholder')}
            maxLength={200}
            className={`${FIELD} min-w-0 flex-1`}
          />
          <Button
            type="submit"
            look="primary"
            size="lg"
            className="shrink-0"
            disabled={busy || (!checkInChanged && !commitmentChanged)}
          >
            <Check size={18} aria-hidden="true" />
            {t('b.save')}
          </Button>
        </div>
      </div>
      {failed ? <SaveFailed /> : null}
    </form>
  );
}

function SaveFailed() {
  const { t } = useT();
  return (
    <p className="error m-0 text-sm" role="alert">
      {t('n.save_failed')}
    </p>
  );
}

/** The first thing a new week asks you. */
function HowDidItGo({
  pending,
  onSaved,
}: {
  pending: { week: string; body: string };
  onSaved: () => void;
}) {
  const { t, lang } = useT();
  const [reflection, setReflection] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function answer(outcome: 'done' | 'missed') {
    setBusy(true);
    setFailed(false);
    try {
      await saveCommitmentOutcome(pending.week, outcome, reflection);
      onSaved();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="rounded-[var(--radius-control)] border border-line bg-panel p-4"
      data-testid="how-did-it-go"
    >
      <p className="m-0 text-[1.0625rem]">
        {t('b.you_said', {
          week: t('b.week_of', { date: weekDate(pending.week, lang) }),
          body: pending.body,
        })}
      </p>
      <label htmlFor="reflection" className="sr-only">
        {t('b.how_did_it_go')}
      </label>
      <input
        id="reflection"
        value={reflection}
        onChange={(e) => setReflection(e.target.value)}
        placeholder={t('b.how_did_it_go')}
        maxLength={280}
        className={`${FIELD} mt-3`}
      />
      <div className="mt-3 flex items-center gap-2">
        <Button look="primary" size="lg" onClick={() => void answer('done')} disabled={busy}>
          <Check size={18} aria-hidden="true" />
          {t('b.did_it')}
        </Button>
        <Button look="quiet" size="lg" onClick={() => void answer('missed')} disabled={busy}>
          {t('b.didnt')}
        </Button>
      </div>
      {failed ? <SaveFailed /> : null}
    </section>
  );
}
