import { useEffect, useRef, useState } from 'react';
import { Head, Link } from '@inertiajs/react';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import {
    AlertCircle,
    CalendarDays,
    CheckCircle2,
    ChevronLeft,
    Eye,
    FileText,
    ImageIcon,
    Loader2,
    Ruler,
    Upload,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import axios from 'axios';
import AppLogoIcon from '@/components/app-logo-icon';
import TurnstileWidget from '@/components/turnstile-widget';
import {
    Attachment,
    AttachmentAction,
    AttachmentActions,
    AttachmentContent,
    AttachmentDescription,
    AttachmentMedia,
    AttachmentTitle,
    AttachmentTrigger,
} from '@/components/ui/attachment';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from '@/components/ui/popover';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { compressImageFile } from '@/lib/compress-image';
import { materializeFile } from '@/lib/materialize-file';
import { cn } from '@/lib/utils';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB per berkas
const MAX_RAW_IMAGE_BYTES = 25 * 1024 * 1024; // batas awal sebelum auto-kompres gambar
const MAX_TOTAL_UPLOAD_BYTES = 90 * 1024 * 1024; // 90 MB total (di bawah batas server 95 MB)
const UPLOAD_TIMEOUT_MS = 95_000;

const FILE_FIELDS = [
    {
        key: 'sertifikatMakesta',
        label: 'Sertifikat MAKESTA',
        description: 'PDF, maksimal 10 MB',
        accept: 'application/pdf,.pdf',
        kind: 'pdf',
    },
    {
        key: 'sertifikatLakmud',
        label: 'Sertifikat LAKMUD',
        description: 'PDF, maksimal 10 MB',
        accept: 'application/pdf,.pdf',
        kind: 'pdf',
    },
    {
        key: 'rekomendasi',
        label: 'Surat Rekomendasi PAC / PC',
        description: 'PDF, maksimal 10 MB',
        accept: 'application/pdf,.pdf',
        kind: 'pdf',
    },
    {
        key: 'essay',
        label: 'Esai Karya Tulis',
        description: 'PDF, maksimal 10 MB',
        accept: 'application/pdf,.pdf',
        kind: 'pdf',
    },
    {
        key: 'ktpKta',
        label: 'Kartu Tanda Penduduk (KTP)',
        description: 'PDF atau gambar, maksimal 10 MB',
        accept: 'application/pdf,.pdf,image/jpeg,image/png,.jpg,.jpeg,.png',
        kind: 'mixed',
    },
    {
        key: 'formulir',
        label: 'Scan Formulir Pendaftaran',
        description: 'PDF, maksimal 10 MB',
        accept: 'application/pdf,.pdf',
        kind: 'pdf',
    },
    {
        key: 'paktaIntegritas',
        label: 'Pakta Integritas Bermaterai',
        description: 'PDF atau gambar, maksimal 10 MB',
        accept: 'application/pdf,.pdf,image/jpeg,image/png,.jpg,.jpeg,.png',
        kind: 'mixed',
    },
    {
        key: 'fotoFormal',
        label: 'Foto Formal 3×4',
        description: 'Background merah, JPG/PNG, maksimal 10 MB',
        accept: 'image/jpeg,image/png,.jpg,.jpeg,.png',
        kind: 'image',
    },
    {
        key: 'buktiPembayaran',
        label: 'Bukti Pembayaran',
        description: 'PDF atau gambar, maksimal 10 MB',
        accept: 'application/pdf,.pdf,image/jpeg,image/png,.jpg,.jpeg,.png',
        kind: 'mixed',
    },
] as const;

const SHIRT_SIZES = [
    { size: 'S', length: 66, width: 45 },
    { size: 'M', length: 69, width: 48 },
    { size: 'L', length: 71, width: 51 },
    { size: 'XL', length: 73, width: 54 },
    { size: 'XXL', length: 75, width: 57 },
    { size: '3XL', length: 77, width: 60 },
] as const;

type FileKey = (typeof FILE_FIELDS)[number]['key'];
type FileField = (typeof FILE_FIELDS)[number];

const REQUIRED_TEXT_FIELDS = [
    'name',
    'gender',
    'shirtSize',
    'delegation',
    'reason',
    'whatsapp',
    'birthDate',
    'email',
] as const;

const FIELD_LABELS: Record<(typeof REQUIRED_TEXT_FIELDS)[number], string> = {
    name: 'Nama Lengkap',
    gender: 'Jenis Kelamin',
    shirtSize: 'Ukuran Baju',
    delegation: 'Delegasi / Utusan',
    reason: 'Alasan Mengikuti Pelatihan',
    whatsapp: 'Nomor WhatsApp',
    birthDate: 'Tanggal Lahir',
    email: 'Alamat Email',
};

const initialData = {
    name: '',
    gender: '',
    shirtSize: '',
    delegation: '',
    reason: '',
    whatsapp: '',
    birthDate: '',
    email: '',
};

function readableFileSize(bytes: number) {
    return bytes < 1024 * 1024
        ? `${Math.max(1, Math.round(bytes / 1024))} KB`
        : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function isImageFile(file: File) {
    const extension = file.name.split('.').pop()?.toLowerCase();

    return (
        ['image/jpeg', 'image/png'].includes(file.type) ||
        ['jpg', 'jpeg', 'png'].includes(extension ?? '')
    );
}

function isFileAllowed(field: FileField, file: File) {
    const extension = file.name.split('.').pop()?.toLowerCase();
    const isPdf = file.type === 'application/pdf' || extension === 'pdf';
    const isImage = isImageFile(file);

    if (field.kind === 'pdf') return isPdf;
    if (field.kind === 'image') return isImage;
    return isPdf || isImage;
}

function resolveRegistrationErrorMessage(
    error: unknown,
    lastProgressPercent: number,
): string {
    if (!axios.isAxiosError(error)) {
        return 'Gagal mengirim pendaftaran. Silakan coba lagi.';
    }

    if (!error.response) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            return 'Perangkat Anda kehilangan koneksi internet. Periksa jaringan lalu coba lagi.';
        }

        if (error.code === 'ECONNABORTED') {
            return `Waktu unggah habis (${lastProgressPercent}%). Periksa kecepatan jaringan Anda atau kecilkan ukuran berkas lalu coba lagi.`;
        }

        if (lastProgressPercent === 0) {
            return 'Gagal memulai unggahan berkas (0%). Pastikan sinyal internet stabil dan coba kirim ulang (atau gunakan Wi-Fi).';
        }

        return `Koneksi terputus saat mengunggah berkas (${lastProgressPercent}%). Periksa jaringan internet Anda lalu coba lagi.`;
    }

    const { status, data } = error.response;
    const responseData =
        typeof data === 'object' && data !== null
            ? (data as {
                  error?: unknown;
                  message?: unknown;
                  errors?: Record<string, string[]>;
              })
            : null;

    if (typeof responseData?.error === 'string' && responseData.error.trim()) {
        return responseData.error;
    }

    const firstValidationError = responseData?.errors
        ? Object.values(responseData.errors)[0]?.[0]
        : null;
    if (
        typeof firstValidationError === 'string' &&
        firstValidationError.trim()
    ) {
        return firstValidationError;
    }

    if (status === 413) {
        return 'Total ukuran berkas terlalu besar untuk diproses server. Kecilkan ukuran berkas PDF atau foto lalu coba lagi.';
    }

    if (status === 419) {
        return 'Sesi halaman sudah kedaluwarsa. Muat ulang halaman ini lalu kirim ulang pendaftaran.';
    }

    if (status === 429) {
        return 'Terlalu banyak percobaan pendaftaran. Tunggu beberapa menit lalu coba lagi.';
    }

    if (status === 403) {
        return 'Permintaan ditolak oleh sistem keamanan. Muat ulang halaman atau coba gunakan jaringan lain.';
    }

    if (status === 502 || status === 503 || status === 504 || status === 524) {
        return 'Server sedang sibuk atau waktu pemrosesan habis. Silakan coba kirim ulang beberapa saat lagi.';
    }

    if (
        typeof responseData?.message === 'string' &&
        responseData.message.trim()
    ) {
        return responseData.message;
    }

    return 'Gagal mengirim pendaftaran. Silakan coba lagi.';
}

export default function Register({
    isOpen,
    turnstileSiteKey,
}: {
    isOpen: boolean;
    turnstileSiteKey?: string | null;
}) {
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);
    const [success, setSuccess] = useState(false);
    const [calendarOpen, setCalendarOpen] = useState(false);
    const [turnstileToken, setTurnstileToken] = useState('');
    const [turnstileResetKey, setTurnstileResetKey] = useState(0);
    const [data, setData] = useState(initialData);
    const [files, setFiles] = useState<Partial<Record<FileKey, File>>>({});
    const [previews, setPreviews] = useState<Partial<Record<FileKey, string>>>(
        {},
    );
    const [processingFields, setProcessingFields] = useState<
        Partial<Record<FileKey, boolean>>
    >({});
    const previewUrls = useRef<Partial<Record<FileKey, string>>>({});
    const selectionSeq = useRef<Partial<Record<FileKey, number>>>({});

    const selectedFilesCount = FILE_FIELDS.reduce(
        (count, field) => (files[field.key] ? count + 1 : count),
        0,
    );
    const totalUploadBytes = FILE_FIELDS.reduce(
        (total, field) => total + (files[field.key]?.size ?? 0),
        0,
    );
    const isTotalOverLimit = totalUploadBytes > MAX_TOTAL_UPLOAD_BYTES;
    const isAnyFieldProcessing = Object.values(processingFields).some(Boolean);

    useEffect(() => {
        return () => {
            Object.values(previewUrls.current).forEach((url) => {
                if (url) URL.revokeObjectURL(url);
            });
        };
    }, []);

    const handleChange = (key: keyof typeof initialData, value: string) => {
        // Sanitasi input di sisi frontend
        let sanitized = value;
        if (key === 'name') {
            // Hanya huruf, spasi, titik, koma, tanda hubung, apostrof
            sanitized = value.replace(
                /[^a-zA-Z\u00C0-\u024F\u0400-\u04FF\s.',-]/g,
                '',
            );
        } else if (key === 'delegation') {
            // Huruf, angka, spasi, titik, koma, tanda hubung, garis miring
            sanitized = value.replace(
                /[^a-zA-Z\u00C0-\u024F\u0400-\u04FF\d\s.',/-]/g,
                '',
            );
        } else if (key === 'whatsapp') {
            // Hanya angka dan tanda + di awal
            sanitized = value.replace(/[^0-9+]/g, '');
            // Tanda + hanya boleh di awal
            if (sanitized.indexOf('+') > 0) {
                sanitized = sanitized.replace(/\+/g, '');
            }
        }
        setData((current) => ({ ...current, [key]: sanitized }));
    };

    const handleFileChange = async (field: FileField, file: File | null) => {
        const currentSeq = (selectionSeq.current[field.key] ?? 0) + 1;
        selectionSeq.current[field.key] = currentSeq;

        if (!file) {
            const oldUrl = previewUrls.current[field.key];
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            delete previewUrls.current[field.key];
            setProcessingFields((current) => {
                const next = { ...current };
                delete next[field.key];
                return next;
            });
            setFiles((current) => {
                const next = { ...current };
                delete next[field.key];
                return next;
            });
            setPreviews((current) => {
                const next = { ...current };
                delete next[field.key];
                return next;
            });
            return;
        }

        if (!isFileAllowed(field, file)) {
            toast.error(`Format berkas ${field.label} tidak sesuai.`);
            return;
        }

        const imageSelected = isImageFile(file);
        if (!imageSelected && file.size > MAX_FILE_SIZE_BYTES) {
            toast.error(`${field.label} melebihi batas 10 MB.`);
            return;
        }
        if (imageSelected && file.size > MAX_RAW_IMAGE_BYTES) {
            toast.error(`${field.label} melebihi batas 10 MB.`);
            return;
        }

        let processedFile: File;
        setProcessingFields((current) => ({
            ...current,
            [field.key]: true,
        }));

        try {
            // Salin berkas ke memori browser agar tidak gagal dibaca saat submit
            // (mengatasi handle `content://` sementara yang sering kedaluwarsa di Android Chrome)
            const materializedFile = await materializeFile(file);
            processedFile =
                imageSelected && materializedFile.size >= 1024 * 1024
                    ? await compressImageFile(materializedFile)
                    : materializedFile;
        } catch (error: unknown) {
            if (selectionSeq.current[field.key] === currentSeq) {
                const isEmptyFile =
                    error instanceof Error && error.message === 'EMPTY_FILE';
                toast.error(
                    isEmptyFile
                        ? `Berkas ${field.label} kosong atau rusak. Pilih berkas lain yang valid.`
                        : `Berkas ${field.label} tidak dapat dibaca dari perangkat. Simpan berkas di memori internal (folder Download) lalu pilih ulang.`,
                );
            }
            return;
        } finally {
            if (selectionSeq.current[field.key] === currentSeq) {
                setProcessingFields((current) => {
                    const next = { ...current };
                    delete next[field.key];
                    return next;
                });
            }
        }

        if (selectionSeq.current[field.key] !== currentSeq) {
            return;
        }

        if (processedFile.size > MAX_FILE_SIZE_BYTES) {
            toast.error(`${field.label} melebihi batas 10 MB.`);
            return;
        }

        const oldUrl = previewUrls.current[field.key];
        if (oldUrl) URL.revokeObjectURL(oldUrl);

        const previewUrl = URL.createObjectURL(processedFile);
        previewUrls.current[field.key] = previewUrl;
        setFiles((current) => ({ ...current, [field.key]: processedFile }));
        setPreviews((current) => ({ ...current, [field.key]: previewUrl }));
    };

    const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (isAnyFieldProcessing) {
            toast.error(
                'Tunggu proses penyiapan berkas selesai terlebih dahulu.',
            );
            return;
        }

        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            toast.error(
                'Perangkat Anda sedang offline. Aktifkan internet (Wi-Fi atau data seluler) lalu coba lagi.',
            );
            return;
        }

        for (const field of REQUIRED_TEXT_FIELDS) {
            if (!data[field]) {
                toast.error(`${FIELD_LABELS[field]} wajib diisi.`);
                return;
            }
        }
        for (const field of FILE_FIELDS) {
            if (!files[field.key]) {
                toast.error(`${field.label} wajib diunggah.`);
                return;
            }
        }
        if (totalUploadBytes > MAX_TOTAL_UPLOAD_BYTES) {
            toast.error(
                'Total ukuran seluruh berkas melebihi batas 90 MB. Kecilkan ukuran file PDF atau foto terlebih dahulu.',
            );
            return;
        }
        if (turnstileSiteKey && !turnstileToken) {
            toast.error('Selesaikan verifikasi keamanan terlebih dahulu.');
            return;
        }

        setIsSubmitting(true);
        setUploadProgress(0);
        let lastProgressPercent = 0;
        const formData = new FormData();
        Object.entries(data).forEach(([key, value]) =>
            formData.append(key, value),
        );
        FILE_FIELDS.forEach((field) => {
            const file = files[field.key];
            if (file) formData.append(field.key, file);
        });
        formData.append('cf-turnstile-response', turnstileToken);

        try {
            const response = await axios.post('/register', formData, {
                timeout: UPLOAD_TIMEOUT_MS,
                onUploadProgress: (progressEvent) => {
                    if (!progressEvent.total) return;
                    const percent = Math.min(
                        100,
                        Math.round(
                            (progressEvent.loaded * 100) / progressEvent.total,
                        ),
                    );
                    lastProgressPercent = percent;
                    setUploadProgress(percent);
                },
            });
            if (response.data.success) {
                toast.success('Pendaftaran berhasil dikirim!');
                setSuccess(true);
            }
        } catch (error: unknown) {
            toast.error(
                resolveRegistrationErrorMessage(error, lastProgressPercent),
            );
            setTurnstileToken('');
            setTurnstileResetKey((current) => current + 1);
        } finally {
            setIsSubmitting(false);
            setUploadProgress(null);
        }
    };

    if (!isOpen || success) {
        const registrationSucceeded = success;
        return (
            <main className="bg-muted/30 flex min-h-screen items-center justify-center p-6">
                <Head
                    title={
                        registrationSucceeded
                            ? 'Pendaftaran Berhasil'
                            : 'Pendaftaran Ditutup'
                    }
                />
                <Card className="w-full max-w-md text-center">
                    <CardHeader className="items-center">
                        <div
                            className={cn(
                                'mb-2 flex size-16 items-center justify-center rounded-full',
                                registrationSucceeded
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : 'bg-destructive/10 text-destructive',
                            )}
                        >
                            {registrationSucceeded ? (
                                <CheckCircle2 className="size-8" />
                            ) : (
                                <AlertCircle className="size-8" />
                            )}
                        </div>
                        <CardTitle className="text-2xl">
                            {registrationSucceeded
                                ? 'Pendaftaran Berhasil!'
                                : 'Pendaftaran Ditutup'}
                        </CardTitle>
                        <CardDescription className="text-sm leading-relaxed">
                            {registrationSucceeded
                                ? 'Data dan berkas Anda telah tersimpan. Kami telah mengirimkan email konfirmasi ke alamat email Anda. Silakan cek inbox atau folder spam untuk melihat detail pendaftaran dan link grup WhatsApp.'
                                : 'Formulir LATIN & LATPEL 2026 sedang ditutup oleh panitia.'}
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button className="w-full" asChild>
                            <Link
                                href={
                                    registrationSucceeded ? '/pendaftar' : '/'
                                }
                            >
                                {registrationSucceeded
                                    ? 'Cek Status Pendaftaran'
                                    : 'Kembali ke Beranda'}
                            </Link>
                        </Button>
                    </CardContent>
                </Card>
            </main>
        );
    }

    const selectedBirthDate = data.birthDate
        ? new Date(`${data.birthDate}T00:00:00`)
        : undefined;

    return (
        <main className="bg-muted/30 min-h-screen py-8 lg:py-10">
            <Head title="Formulir Pendaftaran - LATIN & LATPEL 2026" />

            <div className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8">
                <header className="mb-6 space-y-5">
                    <Button variant="ghost" size="sm" asChild>
                        <Link href="/">
                            <ChevronLeft /> Kembali ke Beranda
                        </Link>
                    </Button>
                    <div className="flex items-center gap-4">
                        <AppLogoIcon className="size-14 shrink-0 mix-blend-multiply" />
                        <div>
                            <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
                                Formulir Pendaftaran
                            </h1>
                            <p className="text-muted-foreground text-sm">
                                LATIN & LATPEL PC IPNU IPPNU Kabupaten Magetan
                                2026
                            </p>
                        </div>
                    </div>
                </header>

                <Card>
                    <CardContent>
                        <form onSubmit={handleSubmit} className="space-y-8">
                            <section className="space-y-5">
                                <div>
                                    <h2 className="text-lg font-semibold">
                                        1. Biodata Diri
                                    </h2>
                                    <p className="text-muted-foreground text-sm">
                                        Isi identitas sesuai dokumen resmi yang
                                        diunggah.
                                    </p>
                                </div>
                                <Separator />

                                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
                                    <div className="space-y-2 md:col-span-2 xl:col-span-2">
                                        <Label htmlFor="name">
                                            Nama Lengkap (Sesuai KTP)
                                        </Label>
                                        <Input
                                            id="name"
                                            value={data.name}
                                            onChange={(event) =>
                                                handleChange(
                                                    'name',
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="Masukkan nama lengkap"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Jenis Kelamin</Label>
                                        <Select
                                            value={data.gender}
                                            onValueChange={(value) =>
                                                handleChange('gender', value)
                                            }
                                            required
                                        >
                                            <SelectTrigger className="w-full">
                                                <SelectValue placeholder="Pilih jenis kelamin" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Laki-laki">
                                                    Laki-laki (IPNU)
                                                </SelectItem>
                                                <SelectItem value="Perempuan">
                                                    Perempuan (IPPNU)
                                                </SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <Label>Ukuran Baju</Label>
                                            <Dialog>
                                                <DialogTrigger asChild>
                                                    <button
                                                        type="button"
                                                        className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-[#1a4d2e] hover:underline"
                                                    >
                                                        <Ruler className="size-3" />
                                                        Size Chart
                                                    </button>
                                                </DialogTrigger>
                                                <DialogContent className="sm:max-w-md">
                                                    <DialogHeader>
                                                        <DialogTitle className="flex items-center gap-2 text-base font-semibold">
                                                            <Ruler className="size-5 text-[#1a4d2e]" />
                                                            Panduan Ukuran Baju
                                                            (Size Chart)
                                                        </DialogTitle>
                                                        <DialogDescription className="text-muted-foreground text-xs">
                                                            Standar ukuran
                                                            seragam kegiatan
                                                            LATIN &amp; LATPEL
                                                            2026.
                                                        </DialogDescription>
                                                    </DialogHeader>
                                                    <div className="mt-2 overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
                                                        <table className="w-full text-center text-xs sm:text-sm">
                                                            <thead className="bg-muted/60 text-muted-foreground border-b font-semibold">
                                                                <tr>
                                                                    <th className="px-3 py-2.5">
                                                                        Size
                                                                    </th>
                                                                    <th className="px-3 py-2.5">
                                                                        Panjang
                                                                        (cm)
                                                                    </th>
                                                                    <th className="px-3 py-2.5">
                                                                        Lebar
                                                                        (cm)
                                                                    </th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-gray-100">
                                                                {SHIRT_SIZES.map(
                                                                    (item) => (
                                                                        <tr
                                                                            key={
                                                                                item.size
                                                                            }
                                                                            className="hover:bg-muted/30 transition-colors"
                                                                        >
                                                                            <td className="text-foreground px-3 py-2 font-bold">
                                                                                {
                                                                                    item.size
                                                                                }
                                                                            </td>
                                                                            <td className="text-muted-foreground px-3 py-2">
                                                                                {
                                                                                    item.length
                                                                                }
                                                                            </td>
                                                                            <td className="text-muted-foreground px-3 py-2">
                                                                                {
                                                                                    item.width
                                                                                }
                                                                            </td>
                                                                        </tr>
                                                                    ),
                                                                )}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                    <div className="space-y-0.5 rounded-lg border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-800">
                                                        <p className="font-semibold">
                                                            *Toleransi kurang
                                                            dan lebihnya 2 cm
                                                        </p>
                                                        <p className="text-[11px] leading-relaxed text-amber-700">
                                                            Ukuran bisa lebih
                                                            kecil 2 cm atau
                                                            lebih besar 2 cm
                                                            dari size chart di
                                                            atas.
                                                        </p>
                                                    </div>
                                                </DialogContent>
                                            </Dialog>
                                        </div>
                                        <Select
                                            value={data.shirtSize}
                                            onValueChange={(value) =>
                                                handleChange('shirtSize', value)
                                            }
                                            required
                                        >
                                            <SelectTrigger className="w-full">
                                                <SelectValue placeholder="Pilih ukuran baju" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {SHIRT_SIZES.map((item) => (
                                                    <SelectItem
                                                        key={item.size}
                                                        value={item.size}
                                                    >
                                                        <span className="font-semibold">
                                                            {item.size}
                                                        </span>
                                                        <span className="text-muted-foreground ml-2 text-xs">
                                                            (P: {item.length}{' '}
                                                            cm, L: {item.width}{' '}
                                                            cm)
                                                        </span>
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <Label>Tanggal Lahir</Label>
                                        <Popover
                                            open={calendarOpen}
                                            onOpenChange={setCalendarOpen}
                                        >
                                            <PopoverTrigger asChild>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    className={cn(
                                                        'border-input focus-visible:border-ring w-full justify-start text-left font-normal focus-visible:ring-0',
                                                        !selectedBirthDate &&
                                                            'text-muted-foreground',
                                                    )}
                                                >
                                                    <CalendarDays />
                                                    {selectedBirthDate
                                                        ? format(
                                                              selectedBirthDate,
                                                              'dd MMMM yyyy',
                                                              { locale: id },
                                                          )
                                                        : 'Pilih tanggal lahir'}
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent
                                                className="w-auto p-0"
                                                align="start"
                                            >
                                                <Calendar
                                                    mode="single"
                                                    selected={selectedBirthDate}
                                                    onSelect={(date) => {
                                                        if (date) {
                                                            handleChange(
                                                                'birthDate',
                                                                format(
                                                                    date,
                                                                    'yyyy-MM-dd',
                                                                ),
                                                            );
                                                            setCalendarOpen(
                                                                false,
                                                            );
                                                        }
                                                    }}
                                                    captionLayout="dropdown"
                                                    startMonth={
                                                        new Date(1990, 0)
                                                    }
                                                    endMonth={
                                                        new Date(2015, 11)
                                                    }
                                                    disabled={{
                                                        after: new Date(),
                                                    }}
                                                />
                                            </PopoverContent>
                                        </Popover>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="delegation">
                                            Delegasi / Utusan (PAC / PC)
                                        </Label>
                                        <Input
                                            id="delegation"
                                            value={data.delegation}
                                            onChange={(event) =>
                                                handleChange(
                                                    'delegation',
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="Contoh: PAC IPNU Magetan"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="whatsapp">
                                            No. WhatsApp Aktif
                                        </Label>
                                        <Input
                                            id="whatsapp"
                                            type="tel"
                                            inputMode="numeric"
                                            pattern="[0-9+]*"
                                            value={data.whatsapp}
                                            onChange={(event) =>
                                                handleChange(
                                                    'whatsapp',
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="08xxxx"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="email">
                                            Alamat Email
                                        </Label>
                                        <Input
                                            id="email"
                                            type="email"
                                            value={data.email}
                                            onChange={(event) =>
                                                handleChange(
                                                    'email',
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="email@example.com"
                                            required
                                        />
                                    </div>
                                    <div className="space-y-2 md:col-span-2 xl:col-span-4">
                                        <Label htmlFor="reason">
                                            Alasan Mengikuti Pelatihan
                                        </Label>
                                        <Textarea
                                            id="reason"
                                            value={data.reason}
                                            onChange={(event) =>
                                                handleChange(
                                                    'reason',
                                                    event.target.value,
                                                )
                                            }
                                            placeholder="Tuliskan alasan atau motivasi Anda secara singkat dan jelas."
                                            className="min-h-24"
                                            required
                                        />
                                    </div>
                                </div>
                            </section>

                            <section className="space-y-5">
                                <div>
                                    <h2 className="text-lg font-semibold">
                                        2. Unggah Berkas & Dokumen
                                    </h2>
                                    <p className="text-muted-foreground text-sm">
                                        Pilih berkas sesuai format. Klik berkas
                                        terpilih untuk membukanya di tab baru.
                                    </p>
                                </div>
                                <Separator />

                                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                                    {FILE_FIELDS.map((field) => {
                                        const file = files[field.key];
                                        const preview = previews[field.key];
                                        const isProcessing = Boolean(
                                            processingFields[field.key],
                                        );
                                        const imageFile =
                                            file?.type.startsWith('image/');
                                        const inputId = `file-${field.key}`;

                                        return (
                                            <div
                                                key={field.key}
                                                className="min-w-0 space-y-2"
                                            >
                                                <Label htmlFor={inputId}>
                                                    {field.label}
                                                </Label>
                                                <input
                                                    id={inputId}
                                                    type="file"
                                                    accept={field.accept}
                                                    className="sr-only"
                                                    onChange={(event) => {
                                                        const inputElement =
                                                            event.currentTarget;
                                                        const selectedFile =
                                                            inputElement
                                                                .files?.[0] ??
                                                            null;
                                                        void handleFileChange(
                                                            field,
                                                            selectedFile,
                                                        ).finally(() => {
                                                            inputElement.value =
                                                                '';
                                                        });
                                                    }}
                                                />

                                                {isProcessing ? (
                                                    <Attachment
                                                        state="idle"
                                                        className="min-h-20 w-full"
                                                    >
                                                        <AttachmentMedia>
                                                            <Loader2 className="animate-spin" />
                                                        </AttachmentMedia>
                                                        <AttachmentContent>
                                                            <AttachmentTitle>
                                                                Menyiapkan
                                                                berkas...
                                                            </AttachmentTitle>
                                                            <AttachmentDescription>
                                                                Membaca &amp;
                                                                mengoptimalkan
                                                                berkas untuk
                                                                diunggah
                                                            </AttachmentDescription>
                                                        </AttachmentContent>
                                                    </Attachment>
                                                ) : file && preview ? (
                                                    <Attachment className="w-full">
                                                        <AttachmentMedia
                                                            variant={
                                                                imageFile
                                                                    ? 'image'
                                                                    : 'icon'
                                                            }
                                                        >
                                                            {imageFile ? (
                                                                <img
                                                                    src={
                                                                        preview
                                                                    }
                                                                    alt=""
                                                                />
                                                            ) : (
                                                                <FileText />
                                                            )}
                                                        </AttachmentMedia>
                                                        <AttachmentContent>
                                                            <AttachmentTitle>
                                                                {file.name}
                                                            </AttachmentTitle>
                                                            <AttachmentDescription>
                                                                {readableFileSize(
                                                                    file.size,
                                                                )}{' '}
                                                                · Klik untuk
                                                                lihat
                                                            </AttachmentDescription>
                                                        </AttachmentContent>
                                                        <AttachmentActions>
                                                            <AttachmentAction
                                                                asChild
                                                                aria-label={`Lihat ${field.label}`}
                                                            >
                                                                <a
                                                                    href={
                                                                        preview
                                                                    }
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                >
                                                                    <Eye />
                                                                </a>
                                                            </AttachmentAction>
                                                            <AttachmentAction
                                                                type="button"
                                                                aria-label={`Hapus ${field.label}`}
                                                                onClick={() =>
                                                                    void handleFileChange(
                                                                        field,
                                                                        null,
                                                                    )
                                                                }
                                                            >
                                                                <X />
                                                            </AttachmentAction>
                                                        </AttachmentActions>
                                                        <AttachmentTrigger
                                                            asChild
                                                        >
                                                            <a
                                                                href={preview}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                aria-label={`Buka pratinjau ${field.label}`}
                                                            />
                                                        </AttachmentTrigger>
                                                    </Attachment>
                                                ) : (
                                                    <Attachment
                                                        state="idle"
                                                        className="min-h-20 w-full"
                                                    >
                                                        <AttachmentMedia>
                                                            {field.kind ===
                                                            'image' ? (
                                                                <ImageIcon />
                                                            ) : (
                                                                <Upload />
                                                            )}
                                                        </AttachmentMedia>
                                                        <AttachmentContent>
                                                            <AttachmentTitle>
                                                                Pilih berkas
                                                            </AttachmentTitle>
                                                            <AttachmentDescription>
                                                                {
                                                                    field.description
                                                                }
                                                            </AttachmentDescription>
                                                        </AttachmentContent>
                                                        <AttachmentTrigger
                                                            type="button"
                                                            aria-label={`Pilih ${field.label}`}
                                                            onClick={() =>
                                                                document
                                                                    .getElementById(
                                                                        inputId,
                                                                    )
                                                                    ?.click()
                                                            }
                                                        />
                                                    </Attachment>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>

                                {selectedFilesCount > 0 && (
                                    <div
                                        className={cn(
                                            'flex flex-col gap-1 rounded-lg border px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between',
                                            isTotalOverLimit
                                                ? 'border-destructive/50 bg-destructive/5 text-destructive'
                                                : 'border-border bg-muted/40 text-muted-foreground',
                                        )}
                                    >
                                        <span>
                                            {selectedFilesCount} dari{' '}
                                            {FILE_FIELDS.length} berkas dipilih
                                            {isTotalOverLimit
                                                ? ' — melebihi batas total 90 MB, kecilkan ukuran PDF/foto terlebih dahulu.'
                                                : ' · Foto besar dioptimalkan otomatis.'}
                                        </span>
                                        <span className="font-medium tabular-nums">
                                            Total:{' '}
                                            {readableFileSize(totalUploadBytes)}{' '}
                                            / 90 MB
                                        </span>
                                    </div>
                                )}
                            </section>

                            <Separator />
                            <div className="space-y-3">
                                <TurnstileWidget
                                    siteKey={turnstileSiteKey}
                                    action="registration"
                                    resetKey={turnstileResetKey}
                                    onVerify={setTurnstileToken}
                                />
                                <Button
                                    type="submit"
                                    size="lg"
                                    disabled={
                                        isSubmitting ||
                                        isAnyFieldProcessing ||
                                        isTotalOverLimit ||
                                        (Boolean(turnstileSiteKey) &&
                                            !turnstileToken)
                                    }
                                    className="w-full bg-[#1a4d2e] hover:bg-[#123620]"
                                >
                                    {isSubmitting ? (
                                        <>
                                            <Loader2 className="animate-spin" />
                                            {uploadProgress !== null &&
                                            uploadProgress < 100
                                                ? `Mengunggah berkas (${uploadProgress}%)...`
                                                : 'Memverifikasi & memindai berkas...'}
                                        </>
                                    ) : (
                                        'Kirim Pendaftaran'
                                    )}
                                </Button>
                                {isSubmitting && (
                                    <div className="space-y-1.5">
                                        <div className="bg-muted h-2 w-full overflow-hidden rounded-full">
                                            <div
                                                className={cn(
                                                    'h-full rounded-full bg-[#1a4d2e] transition-all duration-200',
                                                    uploadProgress === 100 &&
                                                        'animate-pulse',
                                                )}
                                                style={{
                                                    width: `${uploadProgress ?? 0}%`,
                                                }}
                                            />
                                        </div>
                                        <p className="text-muted-foreground text-center text-xs">
                                            {uploadProgress !== null &&
                                            uploadProgress < 100
                                                ? 'Jangan tutup halaman sampai proses unggah selesai.'
                                                : 'Berkas diterima server, sedang memindai keamanan & menyimpan data...'}
                                        </p>
                                    </div>
                                )}
                                <p className="text-muted-foreground text-center text-xs">
                                    Pastikan seluruh data dan berkas sudah benar
                                    sebelum dikirim.
                                </p>
                            </div>
                        </form>
                    </CardContent>
                </Card>
            </div>
        </main>
    );
}
