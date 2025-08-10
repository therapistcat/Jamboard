export default function Presence({ users }) {
  if (!users?.length) return null
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      {users.map((u) => (
        <span key={u} style={{ background: '#eee', borderRadius: 12, padding: '2px 8px', fontSize: 12 }}>
          {u}
        </span>
      ))}
    </div>
  )
}

