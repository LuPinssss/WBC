using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;

public class VisitAppointmentMappingProfile : Profile
{
    public VisitAppointmentMappingProfile()
    {
        CreateMap<visitappointment, VisitAppointmentResponseDto>()
            .ForMember(dest => dest.ApprovedByName,
                opt => opt.MapFrom(src =>
                    src.ApprovedByUser != null
                        ? $"{src.ApprovedByUser.FirstName} {src.ApprovedByUser.LastName}".Trim()
                        : null))
            .ForMember(dest => dest.CheckedInByName, opt => opt.Ignore())
            .ForMember(dest => dest.CheckedOutByName, opt => opt.Ignore())
            .ForMember(dest => dest.RejectionReason, opt => opt.Ignore());

        CreateMap<CreateVisitAppointmentDto, visitappointment>()
            .ForMember(dest => dest.AppointmentID,
                opt => opt.Ignore())
            .ForMember(dest => dest.Status,
                opt => opt.MapFrom(src => "Pending"))
            .ForMember(dest => dest.ApprovedByUserID,
                opt => opt.Ignore())
            .ForMember(dest => dest.ApprovedAt,
                opt => opt.Ignore())
            .ForMember(dest => dest.CheckInTime,
                opt => opt.Ignore())
            .ForMember(dest => dest.CheckOutTime,
                opt => opt.Ignore())
            .ForMember(dest => dest.CreatedAt,
                opt => opt.Ignore())
            .ForMember(dest => dest.ApprovedByUser,
                opt => opt.Ignore())
            .ForMember(dest => dest.Prisoner,
                opt => opt.Ignore())
            .ForMember(dest => dest.Visitor,
                opt => opt.Ignore());

        CreateMap<UpdateVisitAppointmentDto, visitappointment>()
            .ForMember(dest => dest.AppointmentID,
                opt => opt.Ignore())
            .ForMember(dest => dest.VisitorID,
                opt => opt.Ignore())
            .ForMember(dest => dest.PrisonerID,
                opt => opt.Ignore())
            .ForMember(dest => dest.Status,
                opt => opt.Ignore())
            .ForMember(dest => dest.ApprovedByUserID,
                opt => opt.Ignore())
            .ForMember(dest => dest.ApprovedAt,
                opt => opt.Ignore())
            .ForMember(dest => dest.CheckInTime,
                opt => opt.Ignore())
            .ForMember(dest => dest.CheckOutTime,
                opt => opt.Ignore())
            .ForMember(dest => dest.CreatedAt,
                opt => opt.Ignore())
            .ForMember(dest => dest.ApprovedByUser,
                opt => opt.Ignore())
            .ForMember(dest => dest.Prisoner,
                opt => opt.Ignore())
            .ForMember(dest => dest.Visitor,
                opt => opt.Ignore());
    }
}
