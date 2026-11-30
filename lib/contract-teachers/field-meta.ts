import type {
  ContentResourceId,
  SensitivityLevel,
} from '@/lib/auth/content-access';

export type ContractTeacherFieldKey =
  // teacher detail
  | 'full_name'
  | 'degree_1'
  | 'degree_2'
  | 'school'
  | 'status'
  | 'resign_date'
  | 'remark'
  // employment history
  | 'start_period'
  | 'end_period'
  // testing
  | 'test1'
  | 'test2';

export type ContractTeacherFieldMeta = {
  key: ContractTeacherFieldKey;
  label: string;
  section: ContentResourceId;
  sensitivity: SensitivityLevel;
};

export const CONTRACT_TEACHER_FIELD_META: ContractTeacherFieldMeta[] = [
  { key: 'full_name', label: 'ชื่อ-นามสกุล', section: 'ct_teacher', sensitivity: 1 },
  { key: 'degree_1', label: 'วุฒิการศึกษา 1', section: 'ct_teacher', sensitivity: 1 },
  { key: 'degree_2', label: 'วุฒิการศึกษา 2', section: 'ct_teacher', sensitivity: 1 },
  { key: 'school', label: 'โรงเรียน', section: 'ct_teacher', sensitivity: 1 },
  { key: 'status', label: 'สถานะ', section: 'ct_teacher', sensitivity: 1 },
  { key: 'resign_date', label: 'วันที่ลาออก', section: 'ct_teacher', sensitivity: 2 },
  { key: 'remark', label: 'หมายเหตุ', section: 'ct_teacher', sensitivity: 2 },
  { key: 'start_period', label: 'เริ่มสัญญา', section: 'ct_history', sensitivity: 2 },
  { key: 'end_period', label: 'สิ้นสุดสัญญา', section: 'ct_history', sensitivity: 2 },
  { key: 'test1', label: 'การทดสอบครั้งที่ 1', section: 'ct_testing', sensitivity: 2 },
  { key: 'test2', label: 'การทดสอบครั้งที่ 2', section: 'ct_testing', sensitivity: 2 },
];

export function ctMetaForKey(
  key: ContractTeacherFieldKey
): ContractTeacherFieldMeta | undefined {
  return CONTRACT_TEACHER_FIELD_META.find((f) => f.key === key);
}
