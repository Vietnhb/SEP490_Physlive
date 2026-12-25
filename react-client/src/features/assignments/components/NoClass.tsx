/** A teacher the school has not given a class to yet. */
export default function NoClass() {
  return <section className="card empty-state"><img src="/studio/il-school.svg" alt="" width={180} height={120} />
    <h2 className="h2">Chưa có lớp được phân công</h2><p className="muted">Lớp do nhà trường phân công sẽ xuất hiện ở đây.</p></section>;
}
