import type { Happening } from '../../../server/types.ts';

type Money = (cents: number) => string;
type Details = Record<string, any>;
type Tank = 'tank_tax' | 'tank_wages' | 'tank_free';

const tanks: Record<Tank, string> = { tank_tax: 'uang pajak', tank_wages: 'uang gaji', tank_free: 'sisa' };

export const id = {
  loading: 'Memuat', retry: 'Coba lagi', cancel: 'Batal', skip: 'Langsung ke isi', menu: 'Menu', mainNav: 'Menu utama', language: 'Bahasa',
  hours: (h: number, m: number) => `${h} jam${m ? ` ${m} mnt` : ''}`,
  copied: 'Tersalin', copyFailed: 'Gagal menyalin',
  badAmount: (example: string) => `Tulis angka seperti ${example}.`,
  tanks: {
    tax: { name: 'Pajak', what: 'Disisihkan untuk setor pajak', need: (m: string) => `Harus ada ${m}` },
    wages: { name: 'Gaji', what: 'Disisihkan untuk bayar tukang', need: (m: string) => `Harus ada ${m}` },
    free: { name: 'Sisa', what: 'Milik usaha, boleh dipakai', need: (m: string) => m },
  },
  status: { draft: 'Draf', sent: 'Belum dibayar', part_paid: 'Dibayar sebagian', paid: 'Lunas', void: 'Dibatalkan', approved: 'Disetujui', run_paid: 'Sudah dibayar' },
  late: (days: number) => `Telat ${days} hari`,

  home: {
    title: 'Tagihan dan gaji untuk usaha tukang',
    h1: 'Tagihan dan gaji untuk usaha tukang',
    lede: 'Untuk pemilik usaha pipa air, listrik, atau renovasi yang punya beberapa tukang. Kirim tagihan ke pelanggan, lalu setiap pembayaran langsung dipisah: pajak, gaji tukang, dan sisanya untuk usaha.',
    open: 'Buka demo', opening: 'Menyiapkan demo', resume: 'Lanjutkan demo', note: 'Tanpa daftar. Usaha di dalamnya contoh.',
    pays: 'Pelanggan membayar', taxInput: 'Pajak, %', wagesInput: 'Gaji, %', badPercent: (most: number) => `0 sampai ${most}`,
    rolesTitle: 'Siapa yang memakai Talang',
    roles: {
      owner: { name: 'Pemilik usaha', does: 'Mengirim tagihan, melihat uang yang boleh dipakai, dan membayar gaji.' },
      bookkeeper: { name: 'Admin', does: 'Membuat tagihan dan menyiapkan gaji. Yang menyetujui tetap pemilik.' },
      crew: { name: 'Tukang', does: 'Mencatat jam kerja dan melihat slip gajinya sendiri.' },
      customer: { name: 'Pelanggan', does: 'Membuka tautan tagihan dan membayar, tanpa akun.' },
    },
    enter: 'Masuk', enterAs: (role: string) => `Masuk sebagai ${role.toLowerCase()}`,
    stepsTitle: 'Urutan pemakaiannya',
    steps: [
      ['Pemilik atau admin', 'membuat tagihan dan mengirim tautannya ke pelanggan.'],
      ['Pelanggan', 'membuka tautan itu lalu membayar semua atau sebagian.'],
      ['Talang', 'memisahkan uangnya ke pajak, gaji, dan sisa.'],
      ['Tukang', 'mencatat jam kerjanya.'],
      ['Pemilik', 'membayar tukang dari uang gaji. Kalau uangnya kurang, Talang menolak dan menunjukkan kurangnya berapa.'],
    ],
    taxTitle: 'Berapa persen pajaknya?',
    tax: [
      'Kamu yang mengisi di Pengaturan, dan bisa diubah kapan saja. Contoh ini memakai PPN 11%. Usaha yang belum PKP tidak memungut PPN, jadi isi 0.',
      'Bagian gaji juga kamu yang menentukan. Contoh ini menyisihkan 40% dari harga sebelum pajak.',
      'Talang hanya memisahkan uangnya. Menyetor pajak tetap kamu lakukan sendiri.',
    ],
  },
  footer: { maker: 'Talang dibuat oleh', api: 'Referensi API', fine: 'Proyek portofolio. Usaha, orang, dan uangnya rekaan. Bukan nasihat pajak.' },

  shell: {
    demo: (name: string) => `${name}, usaha contoh`, as: 'Masuk sebagai', leave: 'Keluar dari demo',
    nav: { overview: 'Ringkasan', hours: 'Jam kerja dan gaji', invoices: 'Tagihan', pay: 'Gaji', books: 'Pembukuan', status: 'Status', settings: 'Pengaturan' },
  },

  overview: {
    safe: (m: string) => `${m} boleh dipakai`,
    lede: (paid: string, owed: string | null) => `${paid} masuk dalam 30 hari terakhir.${owed ? ` Pelanggan masih berutang ${owed}.` : ''}`,
    wagesShort: (m: string) => `Uang gaji kurang ${m}, jadi sebanyak itu dari Sisa belum boleh dipakai. Uang gaji bertambah saat pelanggan membayar.`,
    taxShort: (m: string) => `Uang pajak kurang ${m} dari pajak yang sudah dipungut.`,
    held: (m: string) => `${m} masuk tanpa tagihan yang menunggu. Uangnya disimpan terpisah untuk dikembalikan.`,
    move: 'Pindahkan uang',
    guideTitle: 'Cara mencoba demo ini',
    guide: {
      pay: (customer: string) => `Bayar tagihan ${customer} sebagai pelanggan.`, payNone: 'Buat tagihan, kirim, lalu bayar sebagai pelanggan.', payAction: 'Buka halaman bayar',
      back: 'Kembali ke sini. Pajak, gaji, dan sisa sudah bertambah.',
      crew: 'Siapkan gaji, setujui, lalu bayar tukang.', crewAction: 'Buka gaji',
      role: 'Ganti “Masuk sebagai” di atas ke seorang tukang untuk mencatat jam kerja.',
      hide: 'Tutup petunjuk', show: 'Cara mencoba demo ini',
    },
    todoTitle: 'Yang perlu dikerjakan', todoNone: 'Tidak ada. Semua tagihan terkirim dan semua gaji terbayar.',
    todo: {
      late: (n: number) => (n === 1 ? '1 tagihan lewat jatuh tempo' : `${n} tagihan lewat jatuh tempo`), lateAction: 'Kirim pengingat',
      draft: (customer: string) => `Tagihan untuk ${customer} belum dikirim`, draftAction: 'Periksa dan kirim',
      hours: 'Jam kerja tukang belum masuk daftar gaji', hoursAction: 'Siapkan gaji',
      runDraft: (n: number) => `Daftar gaji ${n} menunggu persetujuan pemilik`, runDraftAction: { owner: 'Periksa', other: 'Lihat' },
      runApproved: (n: number) => `Daftar gaji ${n} disetujui, belum dibayar`, runApprovedAction: { owner: 'Bayar tukang', other: 'Lihat' },
    },
    waiting: 'Menunggu dibayar pelanggan', waitingNone: 'Semua tagihan sudah dibayar.', waitingNew: 'Buat tagihan baru',
    due: (day: string) => `Tempo ${day}`, wasDue: (day: string) => `Lewat ${day}`,
    lately: 'Baru saja',
    from: 'Dari', to: 'Ke', holds: (name: string, m: string) => `${name}, isinya ${m}`, sameTank: 'Pilih tujuan yang lain.', amount: 'Jumlah',
  },
  did: (e: Happening, money: Money): string => {
    switch (e.what) {
      case 'draft_written': return 'membuat draf tagihan';
      case 'invoice_sent': return `mengirim tagihan ${e.number} sebesar ${money(e.cents)}`;
      case 'invoice_voided': return `membatalkan tagihan ${e.number}`;
      case 'payment': return `membayar ${money(e.cents)} untuk tagihan ${e.number}${e.excessCents ? `. Kelebihan ${money(e.excessCents)} disimpan untuk dikembalikan` : ''}`;
      case 'reminder_written': return `menulis pengingat untuk tagihan ${e.number}, telat ${e.days} hari`;
      case 'run_prepared': return `menyiapkan daftar gaji ${e.number}`;
      case 'run_approved': return `menyetujui daftar gaji ${e.number}`;
      case 'run_paid': return `membayar tukang ${money(e.cents)}`;
      case 'money_moved': return `memindahkan ${money(e.cents)} dari ${tanks[e.from as Tank]} ke ${tanks[e.to as Tank]}`;
    }
  },

  invoices: {
    title: 'Tagihan', add: 'Buat tagihan', show: 'Tampilkan',
    filters: { all: 'Semua', waiting: 'Belum dibayar', late: 'Telat', drafts: 'Draf', paid: 'Lunas' },
    search: 'Cari pelanggan atau nomor',
    due: (day: string) => `Tempo ${day}`, notSent: 'Belum dikirim', none: 'Belum ada tagihan. Tekan “Buat tagihan”.', noneHere: 'Tidak ada yang cocok.',
  },
  invoice: {
    title: (n: string) => `Tagihan ${n}`, draftTitle: 'Draf tagihan', all: 'Semua tagihan',
    description: 'Keterangan', qty: 'Jumlah', each: 'Harga', amount: 'Total', subtotal: 'Subtotal', tax: (p: string) => `Pajak ${p}`, total: 'Total', paidSoFar: 'Sudah dibayar', left: 'Sisa tagihan',
    customer: 'Pelanggan', sent: 'Dikirim', due: 'Jatuh tempo', time: 'Waktu bayar', timeDays: (n: number) => `${n} hari setelah dikirim`,
    reminder: 'Pengingat siap dikirim', copyMessage: 'Salin pesan', youSend: 'Tempel di WhatsApp atau email. Talang tidak mengirimnya.',
    history: 'Riwayat', send: 'Kirim tagihan', edit: 'Ubah draf', del: 'Hapus draf', openPage: 'Buka halaman bayar', copyLink: 'Salin tautan pelanggan', void: 'Batalkan tagihan',
    linkHelp: 'Kirim tautan ini ke pelanggan. Di demo, buka sendiri dan bayar sebagai pelanggan.',
    went: 'Uangnya masuk ke', willGo: 'Kalau dibayar, uangnya masuk ke', payments: 'Pembayaran',
    voidTitle: (n: string) => `Batalkan tagihan ${n}?`, voidText: 'Pelanggan akan melihat bahwa tagihan ini dibatalkan, dan penjualannya dikeluarkan dari pembukuan. Nomornya tidak dipakai lagi.', keep: 'Tidak jadi',
    delTitle: 'Hapus draf ini?', delText: 'Draf ini belum dikirim dan tidak bisa dikembalikan.',
  },
  editor: {
    newTitle: 'Tagihan baru', editTitle: 'Ubah draf', sentTitle: 'Tagihan ini sudah dikirim', sentText: 'Tagihan yang sudah dikirim tidak bisa diubah. Batalkan, lalu buat yang baru.', back: 'Kembali ke tagihan',
    customer: 'Pelanggan', choose: 'Pilih pelanggan', chooseError: 'Pilih pelanggan dulu.', someoneNew: 'Pelanggan baru',
    name: 'Nama pelanggan', nameError: 'Tulis namanya.', email: 'Email (boleh kosong)',
    lines: 'Pekerjaan dan barang', description: 'Keterangan', qty: 'Jumlah', price: 'Harga satuan', removeLine: (n: number) => `Hapus baris ${n}`, remove: 'Hapus', check: 'Harga ini tidak ada di pesannya. Periksa lagi.',
    linesError: 'Setiap baris perlu keterangan, jumlah, dan harga.', addLine: 'Tambah baris',
    days: 'Waktu bayar, hari', daysError: 'Isi 0 sampai 120.', note: 'Catatan untuk pelanggan (boleh kosong)',
    saveSend: 'Simpan dan kirim', save: 'Simpan draf', noEmail: 'Setelah dikirim, tagihan punya nomor dan tautan. Tautannya kamu kirim sendiri ke pelanggan.',
    paste: 'Isi otomatis dari pesan', pasteLabel: 'Tempel pesan yang kamu kirim ke pelanggan', example: 'Pakai contoh', fill: 'Isikan ke tagihan', reading: 'Membaca',
    found: (n: number, model: boolean) => `${n} baris ditemukan, dibaca oleh ${model ? 'model bahasa' : 'aturan biasa, bukan AI'}. Periksa sebelum dikirim.`,
    foundNone: 'Tidak ada harga di pesan itu. Isi barisnya di bawah.',
  },
  examples: {
    IDR: 'Halo Kafe Kenanga, pekerjaan sudah selesai. 3 jam ongkos tukang @85.000, 2 stop kran 24.500 per buah, dan kran wastafel baru 310.000. Mohon dibayar dalam 7 hari.',
    AUD: 'Hi Bellbird cafe, all done today. 3 hours labour at $85/hr, 2 x isolation valve $24.50 each and a new mixer tap for $310. Please pay within 7 days.',
  },

  customer: {
    strip: 'Ini halaman yang dilihat pelanggan.', stripBack: 'Kembali ke aplikasi',
    missing: 'Tagihan ini tidak ada', missingText: 'Periksa apakah tautannya lengkap, atau minta usaha itu mengirimnya lagi.',
    title: (n: string) => `Tagihan ${n}`, titleNone: 'Tagihan', paid: 'Sudah lunas, terima kasih', void: 'Tagihan ini dibatalkan', toPay: (m: string) => `${m} harus dibayar`,
    about: (n: string, customer: string) => `Tagihan ${n} untuk ${customer}`, due: (d: string) => `jatuh tempo ${d}`, sent: (d: string) => `dikirim ${d}`,
    nothing: 'Tidak ada yang perlu dibayar.', made: 'Dibuat dengan Talang, proyek portofolio', by: 'oleh', fine: 'Usahanya rekaan dan tidak ada uang sungguhan.',
    how: 'Jumlah yang dibayar', all: (m: string) => `Semuanya, ${m}`, part: 'Sebagian', amount: 'Jumlah', only: (m: string) => `Sisa tagihannya hanya ${m}.`, least: (m: string) => `Pembayaran paling kecil ${m}.`,
    opening: 'Membuka halaman pembayaran', pay: (m: string) => `Bayar ${m}`,
    close: 'Tutup', failed: 'Pembayaran tidak berhasil. Tidak ada uang yang ditarik.', received: (m: string) => `${m} sudah diterima.`,
    confirming: 'Memastikan pembayaranmu.', slow: 'Ini lebih lama dari biasanya. Jangan bayar lagi: pembayaranmu akan muncul di sini setelah dipastikan.',
  },

  hoursPage: {
    title: 'Jam kerja dan gaji', earned: (m: string) => `Gajimu sekitar ${m}`, none: 'Semua jam kerjamu sudah dibayar',
    earnedText: (h: string, rate: string) => `Untuk ${h} dengan ${rate} per jam. Dibayar bersama daftar gaji berikutnya.`, noneText: 'Catat hari kerja berikutnya di bawah.',
    log: 'Catat jam kerja', day: 'Tanggal', hours: 'Lama, jam', hoursError: (example: string) => `Tulis jam seperti ${example}.`, note: 'Pekerjaannya (boleh kosong)', save: 'Simpan jam kerja',
    payslips: 'Slip gaji', upTo: (d: string) => `Sampai ${d}`, line: (h: string, rate: string) => `${h} dengan ${rate}`, withheld: 'Potongan pajak', net: 'Diterima', slipsNone: 'Slip pertama muncul setelah gaji pertama dibayar.',
    list: 'Jam kerjamu', listNone: 'Belum ada jam kerja yang dicatat.', locked: 'Masuk daftar gaji', remove: 'Hapus', removeLabel: (h: string, d: string) => `Hapus ${h} pada ${d}`,
  },
  pay: {
    title: 'Gaji', holds: (m: string) => `Uang gaji yang tersedia ${m}.`,
    name: 'Nama', hours: 'Jam', rate: 'Per jam', gross: 'Gaji', withheld: 'Potongan pajak', net: 'Diterima', total: 'Total',
    unpaid: 'Jam kerja yang belum dibayar', upTo: 'Hitung jam kerja sampai', prepare: 'Siapkan daftar gaji', unpaidNone: 'Tidak ada. Jam kerja baru muncul di sini setelah dicatat tukang.',
    runs: 'Daftar gaji', runsNone: 'Belum ada daftar gaji.', run: (n: number) => `Daftar gaji ${n}`, runInfo: (d: string, n: number) => `Jam kerja sampai ${d}, ${n} orang`,
  },
  run: {
    all: 'Semua gaji', by: (d: string, who: string) => `Jam kerja sampai ${d}, disiapkan ${who}`, approvedBy: (who: string) => `, disetujui ${who}`, paidAt: (at: string) => `, dibayar ${at}`,
    takes: (need: string, have: string) => `Dibayar dari uang gaji: perlu ${need}, tersedia ${have}.`, parts: (net: string, tax: string) => `${net} untuk tukang dan ${tax} masuk ke uang pajak.`,
    short: 'Tunggu pelanggan membayar, atau', shortLink: 'pindahkan uang ke Gaji', shortEnd: 'Daftar gaji ini tetap disetujui.',
    approve: 'Setujui', pay: 'Bayar tukang', discard: 'Hapus daftar ini', ownerOnly: { draft: 'Menunggu persetujuan pemilik.', approved: 'Menunggu dibayar oleh pemilik.' },
  },
  books: {
    title: 'Pembukuan', lede: 'Semua uang yang masuk, keluar, dan berpindah. Catatan tidak pernah diubah; kesalahan dibetulkan dengan catatan baru.',
    has: 'Yang dimiliki usaha', owes: 'Yang harus dibayar', earned: 'Pendapatan dan biaya', entries: 'Catatan', account: 'Akun', debit: 'Debit', credit: 'Kredit', older: 'Tampilkan yang lebih lama',
    accounts: {
      tank_tax: 'Uang pajak', tank_wages: 'Uang gaji', tank_free: 'Sisa', held: 'Disimpan untuk dikembalikan', receivable: 'Belum dibayar pelanggan',
      tax_owed: 'Pajak terutang', wages_owed: 'Gaji terutang', customer_credit: 'Harus dikembalikan ke pelanggan', sales: 'Penjualan', wages_expense: 'Biaya gaji',
    },
    kinds: { invoice_sent: 'Tagihan dikirim', invoice_void: 'Tagihan dibatalkan', payment: 'Pembayaran tagihan', payrun_approved: 'Gaji disetujui', payrun_paid: 'Gaji dibayar', move: 'Uang dipindahkan' },
  },
  settings: {
    title: 'Pengaturan', tax: 'Pajak penjualan, %', taxHint: { IDR: 'Contoh ini memakai PPN 11%. Belum PKP? Isi 0. Tagihan yang sudah dikirim tidak ikut berubah.', AUD: 'Contoh ini memakai GST Australia, 10%. Isi 0 kalau tidak memungut pajak. Tagihan yang sudah dikirim tidak ikut berubah.' },
    wages: 'Bagian untuk gaji, %', wagesHint: 'Diambil dari setiap pembayaran setelah pajak dipisahkan. Sesuaikan dengan besarnya gaji tukangmu.', range: (most: number) => `Isi angka 0 sampai ${most}.`,
    preview: (m: string) => `Tagihan untuk pekerjaan seharga ${m} akan terbagi menjadi`,
    reminders: 'Buatkan pengingat untuk tagihan yang telat', remindersHint: 'Setelah 1, 7, dan 14 hari. Kamu yang menyalin dan mengirimnya.', save: 'Simpan pengaturan', saved: 'Tersimpan',
  },
  statusPage: {
    title: 'Status', good: 'Semua berjalan', bad: 'Ada yang perlu dilihat', lede: 'Diperiksa ulang setiap lima detik.',
    booksOk: 'Pembukuan cocok', booksBad: 'Pembukuan tidak cocok', booksText: (n: number, m: string) => `${n} catatan dijumlahkan ulang: ${m} di kedua sisi, dan semua saldo sama.`, booksWrong: (names: string) => `Saldo yang tidak cocok: ${names}.`,
    dbOk: 'Database menjawab', dbBad: 'Database tidak menjawab', kranOk: 'Layanan pembayaran menjawab', kranBad: 'Layanan pembayaran tidak menjawab', kranText: 'Pelanggan belum bisa membayar. Pembayaran yang sudah terjadi akan dicatat setelah layanannya kembali.',
    readerModel: 'Pesan dibaca oleh model bahasa', readerRules: 'Pesan dibaca dengan aturan biasa', readerModelText: 'Kalau gagal, aturan biasa yang dipakai.', readerRulesText: 'Tidak ada model bahasa yang tersambung.',
    notices: 'Kabar dari layanan pembayaran', noticesNone: 'Belum ada. Bayar satu tagihan sebagai pelanggan, lalu kabarnya muncul di sini.',
    outcomes: { recorded: 'Dicatat', already_recorded: 'Sudah pernah dicatat', mismatch: 'Jumlah tidak cocok, tidak dicatat', unknown_checkout: 'Tidak dikenal, tidak dicatat' },
    arrived: (n: number) => (n === 1 ? 'Datang sekali' : `Datang ${n} kali, dicatat sekali`),
    jobs: 'Tugas di belakang layar', kinds: { 'checkout.check': 'Memeriksa hasil pembayaran', 'reminders.scan': 'Mencari tagihan yang telat', 'demo.cleanup': 'Membersihkan demo lama' },
    states: { waiting: 'Menunggu', running: 'Berjalan', done: 'Selesai', dead: 'Berhenti' }, next: (at: string) => `Berikutnya ${at}`, last: (e: string) => `. Masalah terakhir: ${e}`, attempt: (n: number) => `, percobaan ${n} dari 5`,
  },
  reference: { title: 'Referensi API', start: 'Halaman depan', lede: 'Dibuat dari daftar yang sama dengan yang dipakai server, dalam bahasa Inggris. Uang ditulis dalam satuan terkecil, jumlah dalam perseratus, dan persen dalam perseratus persen.', also: 'Buka dalam format OpenAPI' },
  notFound: { title: 'Halaman tidak ada', h1: 'Halaman ini tidak ada', text: 'Alamatnya mungkin salah ketik, atau demonya sudah dihapus.', home: 'Ke halaman depan' },

  /** What went wrong and what to do, by the server's error code. Codes missing here fall back to the server's English text. */
  errors: {
    offline: () => 'Talang tidak bisa dihubungi. Periksa sambungan internetmu, lalu coba lagi.',
    unexpected: () => 'Talang sedang bermasalah. Coba lagi sebentar lagi.',
    bad_request: () => 'Permintaan tidak terbaca. Muat ulang halaman, lalu coba lagi.',
    invalid: (d) => (JSON.stringify(d.fields ?? '').includes('email') ? 'Alamat emailnya belum benar.' : JSON.stringify(d.fields ?? '').includes('minutes') ? 'Satu hari diisi 15 menit sampai 16 jam.' : 'Ada isian yang belum benar. Periksa lagi.'),
    signed_out: () => 'Buka demonya dulu.', not_found: () => 'Data ini tidak ada. Mungkin sudah dihapus.', slow_down: () => 'Terlalu banyak permintaan. Tunggu sebentar, lalu coba lagi.',
    not_allowed: () => 'Bagian ini tidak bisa dibuka dengan peranmu.', wrong_origin: () => 'Permintaan ini datang dari situs lain.',
    too_large: (d, money) => `Satu tagihan paling banyak ${money(d.mostCents)}.`, empty: () => 'Totalnya nol. Isi harganya sebelum mengirim.',
    not_draft: () => 'Ini sudah bukan draf, jadi tidak bisa diubah. Muat ulang halaman.', stale: () => 'Orang lain baru menyimpan draf ini. Muat ulang untuk melihat perubahannya.',
    has_payments: () => 'Tagihan ini sudah dibayar sebagian, jadi tidak bisa dibatalkan.', not_sent: () => 'Hanya tagihan yang sudah dikirim yang bisa dibatalkan.',
    tank_short: (d, money) => `Tidak cukup: ${tanks[d.account as Tank] ?? 'uangnya'} kurang ${money(d.shortCents)}. Tidak ada uang yang berpindah.`,
    same_tank: () => 'Pilih tujuan yang lain.', gone: () => 'Demo ini sudah berakhir. Buka demo baru.',
    not_payable: (d) => (d.status === 'paid' ? 'Tagihan ini sudah lunas.' : 'Tagihan ini dibatalkan.'), too_much: (d, money) => `Sisa tagihannya hanya ${money(d.remainingCents)}.`, too_little: (d, money) => `Pembayaran paling kecil ${money(d.leastCents)}.`,
    payment_service_down: () => 'Layanan pembayaran tidak menjawab. Tidak ada uang yang ditarik. Coba lagi sebentar lagi.',
    future: () => 'Pilih hari ini atau tanggal sebelumnya.', too_old: () => 'Jam kerja lebih dari 60 hari lalu harus lewat pemilik.', locked: () => 'Jam kerja ini sudah masuk daftar gaji.',
    bad_cursor: () => 'Daftar ini sudah berubah. Muat ulang halaman.',
    nothing_to_pay: () => 'Tidak ada jam kerja yang belum dibayar sampai tanggal itu.', hours_changed: () => 'Jam kerjanya baru saja berubah. Coba lagi.', not_approved: () => 'Daftar gaji ini tidak sedang menunggu dibayar.', not_dead: () => 'Tugas ini tidak berhenti, jadi tidak perlu diulang.',
  } as Record<string, (details: Details, money: Money) => string>,
};
export type Words = typeof id;
