import { TextDialog } from './TextDialog';

type Props = {
  /** The highlighted text. */
  quote: string;
  note: string;
  onSave: (note: string) => void;
  onClose: () => void;
};

export const NoteDialog = ({ quote, note, onSave, onClose }: Props) => (
  <TextDialog
    title={note ? 'Edit note' : 'Add note'}
    quote={quote}
    label="Note"
    placeholder="Write a note"
    value={note}
    multiline
    maxLength={4000}
    onSave={onSave}
    onClose={onClose}
  />
);
