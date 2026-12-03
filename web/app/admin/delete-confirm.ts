// Whether the text typed into the delete dialog is the student's Student number, the check that
// keeps Delete student disabled until the Administrator has named who goes. Case and the spaces
// around it don't matter; every character of the number does.
export function deleteConfirmed(typed: string, studentNumber: string): boolean {
  return typed.trim().toUpperCase() === studentNumber.trim().toUpperCase()
}
