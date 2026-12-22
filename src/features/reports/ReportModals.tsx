import { useEffect, useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { ApiError } from '../../shared/api/client';
import { resolveApiUrl } from '../../shared/config';
import { useSessionManager } from '../../shared/auth/AuthProvider';
import { usePagedQuery, useQueryClient } from '../../shared/query';
import { AppText, Button, Card, EmptyState, TextField, UploadPicker, useToast } from '../../shared/ui';
import { createFileUploader } from '../../shared/upload/fileUploader';
import { EVIDENCE_RULES } from '../../shared/upload/types';
import { useModal } from '../../navigation/ModalCoordinator';
import { ChipRow, ModalList, errorMessage, fieldError, formatDate, styles } from '../community/shared';
import {
  REPORT_REASONS,
  REPORT_STATUS_LABEL,
  TARGET_LABEL,
  tv3Keys,
  type FileAccess,
  type Report,
  type ReportReason,
  type ReportTargetType,
} from '../community/types';

// U54 — Báo cáo vi phạm (any target: post, comment, document, and TV2/TV1 targets) · U55 kết quả.
export function ReportContentModal({ targetType, targetId }: { targetType: ReportTargetType; targetId: string }) {
  const { close, setDirty } = useModal();
  const manager = useSessionManager();
  const queryClient = useQueryClient();
  const toast = useToast();
  const uploader = useMemo(() => createFileUploader(manager, 'EVIDENCE'), [manager]);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [description, setDescription] = useState('');
  const [evidenceFileId, setEvidenceFileId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [created, setCreated] = useState<Report>();
  useEffect(() => {
    if (!created) setDirty(reason !== '' || description !== '' || evidenceFileId !== null);
  }, [created, reason, description, evidenceFileId, setDirty]);

  const needsDescription = reason === 'OTHER';
  const ready = reason !== '' && (!needsDescription || description.trim().length >= 10);

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    try {
      const report = await manager.request<Report>('/reports', {
        method: 'POST',
        body: {
          targetType,
          targetId,
          reason,
          ...(description.trim() ? { description: description.trim() } : {}),
          ...(evidenceFileId ? { evidenceFileIds: [evidenceFileId] } : {}),
        },
      });
      await queryClient.invalidateQueries({ queryKey: tv3Keys.myReports });
      setDirty(false);
      setCreated(report);
    } catch (caught) {
      setError(caught);
      if (!(caught instanceof ApiError) || caught.details.length === 0) toast(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  if (created) {
    // U55 — local only: shows the code returned by U54, no second request.
    return (
      <View style={styles.stack}>
        <EmptyState
          title="Đã gửi báo cáo"
          description="Cảm ơn bạn đã giúp cộng đồng an toàn hơn. Bạn sẽ nhận thông báo khi báo cáo được xử lý."
        />
        <Card>
          <AppText variant="label">Mã báo cáo</AppText>
          <AppText selectable>{created.id}</AppText>
          <AppText variant="caption" muted>{TARGET_LABEL[created.targetType]} · {REPORT_STATUS_LABEL[created.status]}</AppText>
        </Card>
        <Button title="Đóng" onPress={close} />
      </View>
    );
  }

  const duplicate = error instanceof ApiError && error.code === 'REPORT_DUPLICATE';
  return (
    <View style={styles.stack}>
      <AppText muted>Báo cáo {TARGET_LABEL[targetType].toLocaleLowerCase('vi')} chỉ được gửi tới nhóm kiểm duyệt; người bị báo cáo không biết bạn là ai.</AppText>
      <ChipRow<ReportReason>
        label="Lý do"
        value={reason}
        options={REPORT_REASONS}
        onChange={setReason}
      />
      <TextField
        label={needsDescription ? 'Mô tả (bắt buộc)' : 'Mô tả thêm (không bắt buộc)'}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={2000}
        style={styles.multiline}
        error={fieldError(error, 'description')}
        hint={needsDescription ? 'Tối thiểu 10 ký tự.' : undefined}
      />
      <UploadPicker
        label="Tệp minh chứng (không bắt buộc)"
        uploader={uploader}
        rules={EVIDENCE_RULES}
        onChange={setEvidenceFileId}
        hint="Ảnh hoặc tài liệu; tối đa 20 MB. Chỉ bạn và quản trị viên xem được."
      />
      {duplicate && <AppText style={styles.notice}>Bạn đã báo cáo nội dung này và báo cáo vẫn đang được xử lý.</AppText>}
      <Button title="Gửi báo cáo" loading={busy} disabled={!ready || duplicate} onPress={() => submit()} />
      <Button title="Hủy" variant="ghost" onPress={close} />
    </View>
  );
}

// Báo cáo của tôi (GET /users/me/reports) — status and outcome, evidence through file access.
export function MyReportsModal() {
  const manager = useSessionManager();
  const toast = useToast();
  const reports = usePagedQuery<Report>(tv3Keys.myReports, '/users/me/reports');
  const openEvidence = async (fileId: string) => {
    try {
      const access = await manager.request<FileAccess>(`/files/${fileId}/access`);
      await Linking.openURL(resolveApiUrl(access.url));
    } catch (error) {
      toast(errorMessage(error));
    }
  };
  return (
    <ModalList
      query={reports}
      renderItem={report => (
        <Card>
          <AppText variant="heading">
            {TARGET_LABEL[report.targetType]} · {REPORT_REASONS.find(item => item.value === report.reason)?.label ?? report.reason}
          </AppText>
          <AppText variant="caption" muted>
            {REPORT_STATUS_LABEL[report.status]} · gửi {formatDate(report.createdAt)}
            {report.resolvedAt ? ` · xử lý ${formatDate(report.resolvedAt)}` : ''}
          </AppText>
          {!!report.description && <AppText>{report.description}</AppText>}
          <AppText variant="caption" muted selectable>Mã: {report.id}</AppText>
          {report.evidenceFileIds.map((fileId, index) => (
            <Button key={fileId} title={`Mở tệp minh chứng ${index + 1}`} variant="ghost" onPress={() => openEvidence(fileId)} />
          ))}
        </Card>
      )}
      emptyTitle="Bạn chưa gửi báo cáo"
      emptyDescription="Các báo cáo bạn gửi sẽ được hiển thị tại đây."
    />
  );
}
