namespace WBC.Api.Models;

public class Prisoner{
    public int PrisonerId {get;set;}
    public string FirstName {get;set;} = string.Empty;
    public string LastName {get;set;} = string.Empty;
    public string Classification {get;set;} = string.Empty;
}