# Airdrop Gas Base Sepolia

Script untuk mengirim gas (ETH) di Base Sepolia network secara iteratif (satu per satu) menggunakan viem.

## 🚀 Features

- ✅ Mengirim gas ke multiple addresses secara iteratif (satu per satu)
- ✅ Membaca list addresses dari file `.txt`
- ✅ Validasi addresses menggunakan viem
- ✅ Laporan JSON yang diupdate setelah setiap transaksi
- ✅ **Checkpoint/Resume**: Skip address yang sudah success, retry yang failed
- ✅ **Support Append**: Tambah address baru tanpa re-process yang lama
- ✅ **Auto Continue**: Error di tengah? Jalankan lagi untuk continue
- ✅ Error handling untuk setiap transaksi
- ✅ Delay konfigurable antara transaksi
- ✅ Progress tracking real-time
- ✅ Balance checking sebelum mulai
- ✅ TypeScript dengan type safety

## 📋 Prerequisites

- Node.js (v16 atau lebih baru)
- pnpm package manager
- Wallet dengan Base Sepolia ETH
- Private key dari wallet gas station

## 🛠️ Installation

1. Clone atau download project ini

2. Install dependencies:
```bash
pnpm install
```

3. Setup environment variables:
```bash
cp .env.example .env
```

4. Edit file `.env` dan isi dengan private key Anda:
```env
PRIVATE_KEY=your_private_key_here_without_0x
AMOUNT_PER_ADDRESS=0.01
DELAY_MS=1500
```

5. Isi file `addresses.txt` dengan list wallet addresses (satu address per baris):
```
0x1234567890123456789012345678901234567890
0xabcdefabcdefabcdefabcdefabcdefabcdefabcd
0x9876543210987654321098765432109876543210
```

## 🎯 Usage

Run script dengan perintah:
```bash
pnpm dev
```

Script akan:
1. ✅ Check balance wallet gas station
2. ✅ Load checkpoint dari `report.json` (jika ada)
3. ✅ Membaca dan validasi addresses dari `addresses.txt`
4. ✅ Skip addresses yang sudah berhasil dikirim sebelumnya
5. ✅ Mengirim gas ke setiap address satu per satu (new + retry failed)
6. ✅ Menunggu konfirmasi setiap transaksi
7. ✅ Update `report.json` setelah setiap transaksi
8. ✅ Delay sebelum transaksi berikutnya
9. ✅ Menampilkan summary di akhir

## 🔄 Checkpoint/Resume Feature

### Bagaimana Cara Kerjanya?

Script menggunakan `report.json` sebagai checkpoint untuk tracking addresses yang sudah diproses:

- ✅ **Addresses yang SUCCESS** → Di-skip, tidak akan dikirim lagi
- 🔁 **Addresses yang FAILED** → Akan di-retry setiap kali script dijalankan
- 🆕 **Addresses baru** → Akan diproses normal

### Use Cases

**1. Append Addresses Baru**
```bash
# Run pertama dengan 3 addresses
pnpm dev
# ✅ 3 addresses processed

# Tambah 2 addresses baru ke addresses.txt
echo "0x4444..." >> addresses.txt
echo "0x5555..." >> addresses.txt

# Run lagi
pnpm dev
# ✅ Skip 3 addresses yang sudah success
# 📤 Hanya proses 2 addresses baru
```

**2. Continue Setelah Error**
```bash
# Run script, error di tengah jalan (misal: 5/10 done)
pnpm dev
# ✅ 5 success, ❌ script crash

# Jalankan lagi untuk continue
pnpm dev
# ✅ Skip 5 addresses yang sudah success
# 📤 Langsung lanjut ke address ke-6
```

**3. Retry Failed Transactions**
```bash
# Run script, ada yang failed
pnpm dev
# ✅ 8 success, ❌ 2 failed

# Jalankan lagi untuk retry yang failed
pnpm dev
# ✅ Skip 8 addresses yang sudah success
# 🔁 Retry 2 addresses yang failed
```

**4. Reset Checkpoint (Mulai dari Awal)**
```bash
# Hapus report.json untuk reset
rm report.json

# Run lagi akan proses semua dari awal
pnpm dev
```

### Checkpoint Console Output

Saat script detect checkpoint:
```
🔄 Checking checkpoint...
   ✅ Existing report found!
   - Already processed: 5 addresses
   - Success: 5 | Failed: 0
   - Will retry failed: 0 addresses
   - New addresses: 3 addresses
   - Total to process: 3 addresses
```

## 📊 Output

### Console Output
Script akan menampilkan progress real-time di console:
```
🚀 Memulai Airdrop Gas Base Sepolia

📋 Konfigurasi:
   - Network: Base Sepolia (Chain ID: 84532)
   - RPC: https://sepolia.base.org
   - Wallet: 0x...
   - Amount per address: 0.01 ETH
   - Delay: 1500ms

💰 Checking wallet balance...
   Balance: 1.5 ETH

📖 Membaca addresses dari addresses.txt...
   Found 3 valid addresses

📤 [1/3] Mengirim 0.01 ETH ke 0x1234...
⏳ Transaction hash: 0xabc...
✅ Berhasil! Gas used: 21000

📊 Progress:
   Success: 1
   Failed: 0
   Total sent: 0.01 ETH
```

### JSON Report
File `report.json` akan dibuat dan diupdate setelah setiap transaksi:
```json
{
  "startTime": "2024-01-15T10:30:00.000Z",
  "endTime": "2024-01-15T10:35:00.000Z",
  "totalAddresses": 3,
  "successCount": 3,
  "failedCount": 0,
  "totalAmountSent": "0.03",
  "transactions": [
    {
      "address": "0x1234567890123456789012345678901234567890",
      "amount": "0.01",
      "status": "success",
      "txHash": "0xabc...",
      "timestamp": "2024-01-15T10:30:15.000Z",
      "gasUsed": "21000"
    }
  ]
}
```

## ⚙️ Configuration

Edit file `.env` untuk mengubah konfigurasi:

| Variable | Description | Default |
|----------|-------------|---------|
| `PRIVATE_KEY` | Private key wallet gas station (tanpa 0x) | Required |
| `BASE_SEPOLIA_RPC_URL` | Custom RPC URL | `https://sepolia.base.org` |
| `AMOUNT_PER_ADDRESS` | Jumlah ETH per address | `0.01` |
| `DELAY_MS` | Delay antara transaksi (ms) | `1500` |

## 🔒 Security Notes

- ⚠️ **JANGAN** commit file `.env` ke git
- ⚠️ **JANGAN** share private key Anda
- ✅ File `.env` sudah ada di `.gitignore`
- ✅ Gunakan `.env.example` sebagai template

## 📝 File Structure

```
airdrop-gas/
├── src/
│   └── index.ts          # Main script
├── addresses.txt         # List wallet addresses (git ignored jika berisi data real)
├── report.json          # Transaction report (auto-generated, git ignored)
├── .env                 # Environment variables (git ignored)
├── .env.example         # Environment template
├── package.json
├── tsconfig.json
└── README.md
```

## 🐛 Troubleshooting

### Error: PRIVATE_KEY tidak ditemukan
- Pastikan file `.env` sudah dibuat
- Pastikan `PRIVATE_KEY` sudah diisi di `.env`

### Error: Tidak ada address yang valid
- Pastikan file `addresses.txt` ada
- Pastikan addresses valid (format 0x...)
- Pastikan tidak semua baris adalah komentar (#)

### Error: Balance tidak cukup
- Check balance wallet gas station di Base Sepolia
- Pastikan balance cukup untuk total transfer + gas fees

### Transaction failed
- Check apakah address tujuan valid
- Check network connection
- Lihat error detail di `report.json`

### Ingin mulai dari awal (reset checkpoint)
- Hapus file `report.json`: `rm report.json`
- Atau rename untuk backup: `mv report.json report.backup.json`
- Jalankan script lagi: `pnpm dev`

### Script terus skip semua addresses
- Berarti semua addresses sudah SUCCESS di run sebelumnya
- Check `report.json` untuk lihat status
- Untuk re-process: hapus `report.json` dulu

### Addresses yang failed tidak di-retry
- Script otomatis retry failed addresses setiap run
- Check console output untuk confirm retry count
- Check `report.json` untuk lihat addresses yang failed

## 📖 Additional Info

- **Network**: Base Sepolia Testnet
- **Chain ID**: 84532
- **RPC**: https://sepolia.base.org
- **Explorer**: https://sepolia.basescan.org

## 🔗 Links

- [Base Sepolia Faucet](https://www.coinbase.com/faucets/base-ethereum-sepolia-faucet)
- [Base Docs](https://docs.base.org)
- [Viem Docs](https://viem.sh)

## 📄 License

ISC
