/** One employment period (+ the two tests of that period) of a contract teacher. */
export type ContractTeacherPeriod = {
  /** DB identity id (string); `new-…` for rows not yet saved */
  id: string;
  /** YYYY-MM-DD */
  start_period?: string;
  /** YYYY-MM-DD */
  end_period?: string;
  /** YYYY-MM (month + year) */
  test1?: string;
  /** YYYY-MM (month + year) */
  test2?: string;
};

export type ContractTeacher = {
  id: string;
  full_name: string;
  degree_1?: string;
  degree_2?: string;
  province: string;
  /** School name (from the table, or School_Basic when blank) */
  school: string;
  /** School_Basic.school_id as string ('' when unknown) */
  school_id: string;
  status: string;
  /** YYYY-MM-DD */
  resign_date?: string;
  remark?: string;
  /** Newest start_period first */
  periods: ContractTeacherPeriod[];
};

/** Row shown in the school detail quick view */
export type SchoolContractTeacherRow = {
  id: string;
  name: string;
  degree_1?: string;
  degree_2?: string;
  status: string;
  /** YYYY-MM-DD; used to show พ้นสภาพ */
  resign_date?: string;
};
